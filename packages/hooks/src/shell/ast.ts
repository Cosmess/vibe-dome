// Árvore de comandos comum aos leitores de bash, PowerShell e cmd.
//
// O leitor não executa nem expande nada: o que só se sabe em execução ($X, $(...))
// vira o marcador DYN dentro do texto da palavra. Quem classifica o comando vê que
// aquele pedaço é desconhecido e decide (na dúvida, nega).

/** Pedaço de texto que só existe em tempo de execução (área de uso privado do Unicode). */
export const DYN = "\uE000";

/** Marcas de $HOME e $PWD, que quem percorre a árvore troca pelo valor. */
export const HOME_MARK = "\uE001";
export const PWD_MARK = "\uE002";

export type ShellKind = "bash" | "powershell" | "cmd";

export interface Word {
  text: string;
  /** Tinha aspas ou escape: não é palavra reservada nem atribuição. */
  quoted: boolean;
  /** Comandos dentro da palavra: $(...), `...`, <(...). Também são executados. */
  nested: Script[];
}

export interface Assignment {
  name: string;
  value: Word;
}

export interface Redirect {
  /** `<`, `>`, `>>`, `<<` (heredoc), `<<<`... */
  op: string;
  /** Arquivo, ou o conteúdo no caso de heredoc e here-string. */
  target: Word;
}

export interface Command {
  type: "command";
  assignments: Assignment[];
  words: Word[];
  redirects: Redirect[];
}

export interface Group {
  type: "group";
  body: Script;
}

export interface Item {
  /** Operador que liga este item ao anterior. */
  op: ";" | "&&" | "||" | "|" | "&";
  node: Command | Group;
}

export type Script = Item[];

/** O texto não é um comando que o leitor entenda. */
export class ShellSyntaxError extends Error {}

export const isDynamic = (text: string): boolean => text.includes(DYN);

export const literal = (text: string): Word => ({ text, quoted: true, nested: [] });
