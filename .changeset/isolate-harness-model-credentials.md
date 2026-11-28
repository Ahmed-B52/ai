---
"@ai-sdk/harness": patch
"@ai-sdk/harness-codex": patch
"@ai-sdk/harness-deepagents": patch
"@ai-sdk/sandbox-vercel": patch
---
<!-- coderabbit-ai-generated:v1 -->


Keep Codex and DeepAgents provider credentials outside command sandboxes by brokering model API requests through the sandbox provider. Reject credential-bearing configurations that cannot broker credentials and resume state from older sessions.
