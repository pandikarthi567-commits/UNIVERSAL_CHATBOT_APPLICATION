"""Offline inference service. Run separately from the NLP server."""
from contextlib import asynccontextmanager
from hmac import compare_digest
import os
from pathlib import Path
from threading import Lock
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

@asynccontextmanager
async def lifespan(_app: FastAPI):
    if os.getenv('MODEL_REQUIRE_TOKEN') == '1' and len(os.getenv('MODEL_SERVICE_TOKEN', '').strip()) < 32:
        raise RuntimeError('Set MODEL_SERVICE_TOKEN to at least 32 characters.')
    if os.getenv('LOCAL_LLM_WARMUP') == '1':
        response = generate(Request(messages=[{'role': 'user', 'content': 'Reply with OK.'}]))
        if not response['text'].strip():
            raise RuntimeError('Local model warmup returned an empty answer.')
    yield


app = FastAPI(title='Universal Local LLM', lifespan=lifespan)
lock = Lock()
model = tokenizer = None
generation_ready = False

class Request(BaseModel):
    messages: list[dict[str, str]]
    max_new_tokens: int = Field(default=384, ge=1, le=384)

def require_model_token(authorization: str | None = Header(default=None)):
    token = os.getenv('MODEL_SERVICE_TOKEN', '').strip()
    if not token and os.getenv('MODEL_REQUIRE_TOKEN') != '1':
        return
    expected = f'Bearer {token}'.encode('utf-8')
    if len(token) < 32 or not compare_digest((authorization or '').encode('utf-8'), expected):
        raise HTTPException(401, 'Invalid model service credentials', headers={'WWW-Authenticate': 'Bearer'})


@app.get('/health', dependencies=[Depends(require_model_token)])
def health():
    from importlib.metadata import version, PackageNotFoundError
    def installed(name):
        try: return version(name)
        except PackageNotFoundError: return None
    return {'ready': generation_ready, 'model': os.path.basename(os.getenv('LOCAL_MODEL_PATH', '').rstrip('/\\')), 'torch': installed('torch'), 'transformers': installed('transformers'), 'device': str(model.device) if model is not None else None}

@app.get('/ready', dependencies=[Depends(require_model_token)])
def readiness():
    info = health()
    if not info['ready']:
        raise HTTPException(503, 'Model has not been loaded')
    return info


@app.post('/generate', dependencies=[Depends(require_model_token)])
def generate(req: Request):
    global model, tokenizer, generation_ready
    if sum(len(m.get('content','')) for m in req.messages) > 50000:
        raise HTTPException(413, 'Input too long')
    if not lock.acquire(blocking=False):
        raise HTTPException(503, 'Model is busy', headers={'Retry-After': '1'})
    try:
        try:
            import torch
            from transformers import AutoTokenizer, AutoModelForCausalLM
            if model is None:
                path = Path(os.environ['LOCAL_MODEL_PATH']).resolve(strict=True)
                if not (path / 'config.json').is_file():
                    raise ValueError('Local checkpoint must contain config.json')
                loaded_tokenizer = AutoTokenizer.from_pretrained(path, local_files_only=True, trust_remote_code=False)
                loaded_model = AutoModelForCausalLM.from_pretrained(path, local_files_only=True, trust_remote_code=False, torch_dtype='auto').eval()
                if torch.cuda.is_available():
                    loaded_model = loaded_model.to('cuda')
                tokenizer, model = loaded_tokenizer, loaded_model
            prompt = tokenizer.apply_chat_template(req.messages, tokenize=False, add_generation_prompt=True)
            inputs = tokenizer(prompt, return_tensors='pt', add_special_tokens=False).to(model.device)
            if inputs.input_ids.shape[1] > 8192: raise HTTPException(413, 'Context too long')
            with torch.inference_mode():
                ids = model.generate(**inputs, max_new_tokens=req.max_new_tokens, do_sample=False)
            text = tokenizer.decode(ids[0, inputs.input_ids.shape[1]:], skip_special_tokens=True)
            if not text.strip():
                raise HTTPException(503, 'Local model returned an empty answer')
            generation_ready = True
            return {'text': text, 'provider': 'local', 'model': os.path.basename(os.environ['LOCAL_MODEL_PATH']), 'citations': []}
        except HTTPException: raise
        except Exception as exc:
            raise HTTPException(503, 'Local model unavailable; check model files and hardware') from exc
    finally:
        lock.release()


if __name__ == '__main__':
    info = health()
    missing = [name for name in ('torch', 'transformers') if info[name] is None]
    if missing:
        raise SystemExit('Missing local inference dependencies: ' + ', '.join(missing))
    if not os.getenv('LOCAL_MODEL_PATH'):
        raise SystemExit('Set LOCAL_MODEL_PATH to the local model checkpoint directory.')

    request = Request(messages=[{'role': 'user', 'content': 'What is a database? Answer in one short sentence.'}])
    try:
        response = generate(request)
    except HTTPException as exc:
        raise SystemExit(f'Local inference check failed: {exc.__cause__ or exc.detail}') from None
    if not response['text'].strip():
        raise SystemExit('Local inference returned an empty answer.')
    print(f"Local inference passed with {response['model']} on {health()['device']}.")
    print(response['text'])
