'use strict';
const axios = require('axios');
const getProviderPriority = () => ['local'];

function modelConnection() {
  const configuredUrl = process.env.MODEL_SERVICE_URL?.trim();
  const token = process.env.MODEL_SERVICE_TOKEN?.trim();
  if (!configuredUrl) {
    return { base: 'http://127.0.0.1:8002', headers: token ? { Authorization: `Bearer ${token}` } : undefined };
  }
  const url = new URL(configuredUrl);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('MODEL_SERVICE_URL must be an HTTPS base URL without credentials, query, or fragment');
  }
  if (!token || token.length < 32) throw new Error('MODEL_SERVICE_TOKEN must have at least 32 characters');
  return { base: url.href.replace(/\/+$/, ''), headers: { Authorization: `Bearer ${token}` } };
}

async function generate(messages, {web=false,json=false,onToken,signal,timeoutMs,maxNewTokens}={}) {
  signal?.throwIfAborted();
  if (web) throw new Error('WEB_UNAVAILABLE');
  const input = json ? [...messages,{role:'user',content:'Return only valid JSON, without Markdown fences.'}] : messages;
  const timeout = Math.min(timeoutMs ?? Infinity, Number(process.env.LOCAL_LLM_TIMEOUT_MS) || 180000);
  const payload = { messages: input, ...(maxNewTokens ? { max_new_tokens: maxNewTokens } : {}) };
  const { base, headers } = modelConnection();
  const {data} = await axios.post(base+'/generate',payload,{timeout,signal,headers,proxy:false,maxRedirects:0});
  if (typeof data?.text !== 'string' || !data.text.trim()) throw new Error('AI_UNAVAILABLE');
  if(onToken) onToken(data.text);
  return {text:data.text,provider:'local',model:data.model,citations:[]};
}
async function probeModelHealth() {
  try {
    const { base, headers } = modelConnection();
    const { data } = await axios.get(base+'/health', { headers, timeout: 3000, proxy: false, maxRedirects: 0 });
    return data;
  } catch {
    return null;
  }
}
async function getProviderHealth(){
  const info = await probeModelHealth();
  return {primary_provider:'local',priority_order:['local'],providers:{local:{configured:!!info,reachable:!!info,ready:info?.ready===true,active_model:info?.model||null}}};
}
module.exports={generate,getProviderPriority,getProviderHealth,probeModelHealth};
