# Self-managed AI setup and deployment

Inference runs on a self-managed Python worker. Express defaults to `http://127.0.0.1:8002`. For a separate host, configure `MODEL_SERVICE_URL` and `MODEL_SERVICE_TOKEN`. No OpenAI API key is required.

From project root: npm ci --prefix backend; npm ci --prefix frontend. In python, install requirements.txt and requirements-local.txt. Download weights once: python download_model.py --model Qwen/Qwen2.5-1.5B-Instruct --output C:\Models\Qwen2.5-1.5B-Instruct. Set LOCAL_MODEL_PATH to that directory and HF_HUB_OFFLINE=1 and TRANSFORMERS_OFFLINE=1; run python -m uvicorn local_llm:app --host 127.0.0.1 --port 8002. Run NLP on 8001 and backend/frontend as before. No model weights included.

External image generation and live web search are removed/disabled. Registered project APIs and databases remain available; their credentials are separate from AI provider credentials. Existing MongoDB records are not migrated or deleted. Local text output is delivered as a complete chunk, not token streaming.

Chat uses NLP on `127.0.0.1:8001` and disables proxies and redirects for its model clients. Provision NLTK data in advance by running `python -m nlp.nltk_setup` from the `python` directory. The NLP service checks local data at startup.

Approve read-only database resources per application. The chatbot renders matching rows and counts directly from the selected database. It uses approved APIs and project documentation for other project questions, and the offline model for general knowledge. A question that explicitly targets another registered project is rejected before retrieval.

## Self-managed deployment over HTTPS

Build the CPU model worker and mount a compatible checkpoint read-only at `/model`. Run these on the model host from the repository root. The paths shown are examples.

```sh
docker build -f python/Dockerfile.model -t universal-chatbot-model python
docker run -d --name universal-chatbot-model --restart unless-stopped \
  --env-file /secure/model.env \
  --mount type=bind,source=/opt/models/checkpoint,target=/model,readonly \
  -p 127.0.0.1:8002:8002 universal-chatbot-model
```

Set the same `MODEL_SERVICE_TOKEN` of at least 32 characters in the model worker and Express secret stores. The container requires the token and warms the checkpoint during startup.

Put port 8002 behind an HTTPS reverse proxy and configure Express with `MODEL_SERVICE_URL=https://model.example.com`. Leave port 8002 private. The browser calls Express. Express adds the token when calling the self-managed worker. Without `MODEL_SERVICE_URL`, Express uses local loopback. The NLP worker still runs alongside Express on port 8001.

The token-protected `GET /ready` returns 503 until the worker has successfully generated a nonempty response. The container checks this capability during startup, before accepting requests. A worker handles one generation at a time and returns 503 with `Retry-After: 1` when busy.

### Verify the deployment

1. Confirm that the checkpoint has `config.json`, weights, and a usable chat template. The container user needs read access to those files.
2. Check the model container logs for a successful startup. Verify that an authorized request to `https://model.example.com/ready` returns 200, and a request without the service token returns 401.
3. Restart Express after changing the worker settings. As a super administrator, use AI Models or `GET /api/ai/health` to confirm the backend sees the worker as ready.
4. Submit a general question, a project documentation question, and an approved database lookup through Express. Check the answer and source in each result. Compare project-specific values and generated claims with the authoritative records or documents.
5. Verify that another project's explicit request is rejected. Check the unavailable-worker behavior in staging before enabling live traffic.
