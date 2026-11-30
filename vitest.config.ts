import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    env: {
      TABLE_NAME: "Feedbly-test",
      QUEUE_URL: "https://sqs.us-east-2.amazonaws.com/000000000000/feedbly-classificacao",
      TOPIC_ARN: "arn:aws:sns:us-east-2:000000000000:feedbly-alertas",
      GEMINI_SECRET_ID: "feedbly/gemini-api-key",
      SLACK_SECRET_ID: "feedbly/slack-webhook",
      GEMINI_MODEL: "gemini-test",
    },
    coverage: {
      provider: "v8",
      include: ["src/lib/**", "src/handlers/**"],
      exclude: ["src/lib/aws.ts"],
      thresholds: { lines: 80, statements: 80, functions: 80 },
    },
  },
});
