# Imagem única das quatro funções Lambda (ingest, classify, read, notify).
# Cada função escolhe seu handler pelo CMD definido no Terraform (image_config.command).

FROM node:20-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY scripts ./scripts
COPY src ./src
RUN npm run build

# Imagem base oficial da AWS para Lambda: já traz o runtime e o AWS SDK v3.
FROM public.ecr.aws/lambda/nodejs:20
COPY --from=build /app/dist/ ${LAMBDA_TASK_ROOT}/
CMD ["ingest/index.handler"]
