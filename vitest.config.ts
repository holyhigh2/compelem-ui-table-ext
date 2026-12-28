import { defineConfig } from "vitest/config";

// 默认 node 环境；需要 DOM 的测试文件用 `// @vitest-environment jsdom` 单独声明，
// 避免影响 render.test.ts 中「无 document」分支的断言。
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"]
  }
});
