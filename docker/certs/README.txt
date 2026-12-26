Optional extra certificate authorities for the Docker image.

If the build agent or the cluster reaches the internet through something that inspects HTTPS
(a proxy, or antivirus such as Kaspersky Endpoint Security), copy its root CA here as a PEM file ending in .crt (for example miu-root-ca.crt).
The Dockerfile appends every *.crt in this folder to NODE_EXTRA_CA_CERTS, so npm during the
build and the app at runtime trust it. Public CAs keep working either way.

A CA certificate is public, not a secret, so it may be committed.
