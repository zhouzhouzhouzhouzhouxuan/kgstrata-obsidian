// 让 tsc 认识“把文件当文本导入”（esbuild 用 --loader:.txt=text 在构建时内联）。
declare module '*.txt' {
  const content: string;
  export default content;
}
