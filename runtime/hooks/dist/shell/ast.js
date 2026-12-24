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
/** O texto não é um comando que o leitor entenda. */
export class ShellSyntaxError extends Error {
}
export const isDynamic = (text) => text.includes(DYN);
export const literal = (text) => ({ text, quoted: true, nested: [] });
//# sourceMappingURL=ast.js.map