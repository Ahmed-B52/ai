---
"@ai-sdk/harness-claude-code": patch
"@ai-sdk/harness": patch
"@ai-sdk/sandbox-vercel": patch
---
<!-- coderabbit-ai-generated:v1 -->


Keep Claude Code provider credentials outside command sandboxes. Dedicated Vercel sandboxes broker credentials at egress; other deployments can configure an external broker. Start a new session when upgrading from a version that forwarded credentials to the bridge.
