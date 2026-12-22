import { highlight, type HighlightRule } from "@k2b/stdlib";

const literals: HighlightRule[] = [
  { kind: "comment", match: /\/\*[\s\S]*?\*\/|\/\/[^\n]*/ },
  { kind: "string", match: /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`/ },
  { kind: "constant", match: /\b(?:true|false|null|undefined)\b/ },
  { kind: "number", match: /\b\d+(?:\.\d+)?\b/ },
];

const highlightJson = highlight.compile([{ kind: "tag", match: /"(?:\\[\s\S]|[^"\\])*"(?=\s*:)/ }, ...literals]);

const highlightScript = highlight.compile([
  ...literals,
  // A tag follows "<" at the start of an expression. "Map<string>" is a type.
  { kind: "tag", match: /(?<=(?:^|[\s(>{])<\/?)[A-Za-z][\w.-]*/m },
  {
    kind: "keyword",
    match:
      /(?<!\.)\b(?:as|async|await|break|case|catch|class|const|continue|default|delete|do|else|export|extends|finally|for|from|function|if|implements|import|in|instanceof|interface|let|new|of|return|satisfies|switch|this|throw|try|type|typeof|var|void|while|yield)\b(?!\s*:|=)/,
  },
  { kind: "function", match: /\b[A-Za-z_$][\w$]*(?=\()/ },
  { kind: "operator", match: /=>|\.\.\.|[+*/%=&|!<>?-]*=[=>]*|&&|\|\||\?\?|\+\+|--|(?<=\s)[+\-*/%&|!<>?](?=\s)/ },
]);

export function highlightCode(code: string, language: string) {
  if (["bash", "sh", "shell", "zsh"].includes(language)) return highlight.presets.shell(code);
  if (["sql", "pgsql", "postgres", "postgresql", "mysql", "mariadb", "sqlite"].includes(language)) {
    // Commas and brackets are punctuation, not operators.
    return highlight.presets.sql(code).replace(/<span class="hl-operator">([.,;()])<\/span>/g, "$1");
  }
  if (["json", "jsonc"].includes(language)) return highlightJson(code);
  if (["js", "jsx", "javascript", "ts", "tsx", "typescript", "css", "html", "xml"].includes(language)) {
    return highlightScript(code);
  }
  return highlight.escape(code);
}
