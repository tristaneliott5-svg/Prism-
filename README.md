# Prism

A local multi-model collaboration workspace. Planning feeds parallel review and drafting. Final synthesis uses both outputs. Select a role card to read its Activity message, then use Save as PDF to export the final answer.

## Quick start

Install Python 3.10 or later. Run `python server.py` in the project directory and open http://127.0.0.1:8765. The default demo runs locally with no credentials or external dependencies.

## Configure your own models

Copy `config.example.json` to `config.json`. Set `mode` to `live`. For each role in `roles`, enter a provider identifier from the table. You can use the same provider for multiple roles. Under `models`, set the model ID for each selected provider to a text chat model available to your account.

| Provider identifier | Environment variable |
| --- | --- |
| openai | OPENAI_API_KEY |
| claude | ANTHROPIC_API_KEY |
| gemini | GEMINI_API_KEY |
| deepseek | DEEPSEEK_API_KEY |

Set the corresponding API keys in the environment of the terminal that starts the server. In PowerShell, for example, enter an OpenAI key through a masked prompt:

```powershell
$env:OPENAI_API_KEY = (Get-Credential -UserName OpenAI -Message 'Enter your API key').GetNetworkCredential().Password
python server.py
```

Restart the local server and refresh the page. Live mode sends the task and required stage outputs to your chosen providers and may incur charges. Keep credentials in environment variables. Local configuration files are excluded from Git.
