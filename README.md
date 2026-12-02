# Universal Chatbot Application

A project-aware chatbot with a React workspace, an Express API, Python NLP, and a self-managed PyTorch model worker. The chatbot can retrieve live records from approved application databases and APIs, and use project documentation through retrieval-augmented generation.

## Documentation

- [Architecture and end-to-end workflow](PROJECT_DOCUMENTATION.md#architecture)
- [Windows setup and single-command launcher](PROJECT_DOCUMENTATION.md#windows-setup)
- [Project onboarding and approved resources](PROJECT_DOCUMENTATION.md#application-onboarding)
- [Chat routing, intent classification, and RAG](PROJECT_DOCUMENTATION.md#chat-workflow)
- [Local model setup and HTTPS deployment](LOCAL_AI_ONLY.md)
- [API examples and Swagger](PROJECT_DOCUMENTATION.md#api-integration)
- [Verification and troubleshooting](PROJECT_DOCUMENTATION.md#verification-and-troubleshooting)

## Run on Windows

Install the dependencies and configure `backend/.env` using [the setup guide](PROJECT_DOCUMENTATION.md#windows-setup). Run `run_all.bat` from the repository root to build and serve the frontend, start the API, and start the NLP worker. To enable offline generation, install the model dependencies and set `LOCAL_MODEL_PATH` to a compatible checkpoint. The launcher prints the website address.

## Deploy the model

Use the [self-managed HTTPS deployment guide](LOCAL_AI_ONLY.md#self-managed-deployment-over-https) for a separate model host. The browser calls Express. Express calls NLP over loopback and the model over loopback or authenticated HTTPS. Model weights are provisioned independently.

## Answer quality

Live database answers are formatted from the returned records. The intent evaluator reports classifier cross-validation. To assess answer quality on a deployment, verify the actual checkpoint with representative questions and compare its claims against each project's records and documents.
