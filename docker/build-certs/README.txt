Build-time only CA certificates (PEM, *.crt), used by "npm ci" in the Dockerfile and nothing else.

The DevOps agent and developer PCs run Kaspersky Endpoint Security, which re-signs HTTPS with its
own per-machine CA, so npm inside the Linux build fails ("Exit handler never called" /
SELF_SIGNED_CERT_IN_CHAIN). The pipeline step "Export build CA" copies that machine's Kaspersky root
from the Windows certificate store into this folder before docker build. *.crt files here are
git-ignored: they are machine-specific.

Local build on a PC with Kaspersky: export it the same way (see azure-pipelines.yml) or
  certutil -store Root Kaspersky  -> then export that certificate as Base-64 into this folder.
