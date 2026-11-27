import json
import os
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
KEYS = {"claude": "ANTHROPIC_API_KEY", "gemini": "GEMINI_API_KEY", "openai": "OPENAI_API_KEY", "deepseek": "DEEPSEEK_API_KEY",}
URLS = {"claude": "https://api.anthropic.com/v1/messages",
        "openai": "https://api.openai.com/v1/chat/completions",
        "gemini": "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        "deepseek": "https://api.deepseek.com/chat/completions",}
PROMPTS = {
    "plan": "Create a plan with inputs, steps, and acceptance criteria.",
    "review": "Review the plan independently. Rank issues by severity and suggest ways to verify them.",
    "build": "Write a usable draft or code based on the plan and include verification steps.",
    "final": "Combine the plan, draft, and review into a final answer. Address findings and identify open questions."
}
DEMO = {
    "plan": "Define the deliverable and scope.\nList the inputs and verifiable acceptance criteria.",
    "review": "Review: Clarify input sources and boundaries. Check for missing and invalid inputs.",
    "build": "Draft: Organize inputs, validate them, generate results, and review the acceptance criteria.",
    "final": "Demo checklist\n1. Define the goal and inputs.\n2. Check missing values and boundaries.\n3. Generate and verify the results."
}

def config():
    path = ROOT / "config.json"
    return json.loads((path if path.exists() else ROOT / "config.example.json").read_text(encoding="utf-8-sig"))

def call(role, inputs, cfg):
    provider = cfg["roles"][role]
    if cfg["mode"] == "demo":
        time.sleep(0.45 if role != "build" else 0.75)
        return f"Task: {inputs['task'][:100]}\n\n{DEMO[role]}"
    key = os.environ[KEYS[provider]]
    headers = {"Content-Type": "application/json"}
    system = PROMPTS[role] + " Respond in English. Cite sources when referenced. Do not claim to have run code or tools."
    messages = [{"role": "user", "content": json.dumps(inputs, ensure_ascii=False)}]
    body = {"model": cfg["models"][provider], "messages": messages}
    if provider == "claude":
        headers.update({"x-api-key": key, "anthropic-version": "2023-06-01"})
        body.update(system=system, max_tokens=4096)
    else:
        headers["Authorization"] = "Bearer " + key
        messages.insert(0, {"role": "system", "content": system})
    req = Request(URLS[provider], data=json.dumps(body).encode(), headers=headers)
    try:
        with urlopen(req, timeout=120) as resp:
            data = json.load(resp)
        if provider == "claude":
            answer = "\n".join(x["text"] for x in data["content"] if x["type"] == "text")
        else:
            answer = data["choices"][0]["message"]["content"]
        if not isinstance(answer, str) or not answer.strip():
            raise ValueError("The model returned no text. Check compatibility or shorten the task.")
        return answer
    except HTTPError as exc:
        raise ValueError(f"{provider} HTTP {exc.code}. Check the API key, model ID, quota, or service status.") from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise ValueError(f"{provider} connection failed. Check your network or proxy.") from exc

def run(task, cfg, emit):
    if cfg["mode"] not in {"demo", "live"}:
        raise ValueError("Mode must be demo or live.")
    for role in PROMPTS:
        provider = cfg["roles"][role]
        if cfg["mode"] == "live" and provider not in KEYS:
            raise ValueError(f"Invalid provider for {role}.")
        if cfg["mode"] == "live" and (not cfg["models"].get(provider) or not os.getenv(KEYS[provider])):
            raise ValueError(f"Set the model ID for {provider} and the {KEYS[provider]} environment variable.")
    context = {"task": task}

    def stage(role):
        emit({"role": role, "status": "running"})
        try:
            result = call(role, dict(context), cfg)
        except Exception:
            emit({"role": role, "status": "failed"})
            raise
        emit({"role": role, "status": "done", "text": result})
        return result

    context["plan"] = stage("plan")
    with ThreadPoolExecutor(max_workers=2) as pool:
        pending = {pool.submit(stage, role): role for role in ("review", "build")}
        # Both branches read the same plan. Merge only after both finish.
        results = {pending[f]: f.result() for f in as_completed(pending)}
    context.update(results)
    stage("final")
