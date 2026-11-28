---
'@ai-sdk/prodia': patch
---
<!-- coderabbit-ai-generated:v1 -->


Guard language model image URL downloads against private destinations and unsafe redirects. Cancel downloads with the model request, cap them at 100 MiB, and use the image signature to determine the upload media type.
