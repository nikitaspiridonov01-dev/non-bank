/** The build of sql.js without WebAssembly, which a page's security policy may forbid. */
declare module "sql.js/dist/sql-asm.js" {
  export { default } from "sql.js";
}
