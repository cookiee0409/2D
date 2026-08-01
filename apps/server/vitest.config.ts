import { defineConfig } from "vitest/config";

export default defineConfig({
  esbuild: {
    // Colyseus 스키마의 @type 데코레이터는 레거시 데코레이터다.
    // esbuild 는 tsconfig 의 extends 를 따라가지 않으므로 여기서 직접 지정한다.
    tsconfigRaw: {
      compilerOptions: {
        experimentalDecorators: true,
        useDefineForClassFields: false
      }
    }
  },
  test: {
    include: ["src/**/*.test.ts"]
  }
});
