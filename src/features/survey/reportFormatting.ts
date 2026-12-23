const questionLabels: Record<string, string> = {
  age: 'Faixa etária', state: 'Estado', books: 'Livros por mês', formats: 'Formatos de leitura',
  languages: 'Idiomas de leitura', genres: 'Gêneros favoritos', tropes: 'Tropes favoritas',
  kindle: 'Assinatura do Kindle Unlimited', influences: 'Motivos para escolher um livro',
  spending: 'Faixa de gasto mensal', channels: 'Plataformas onde acompanha o LS',
  content: 'Conteúdos favoritos', referral: 'Leituras por indicação do LS', projects: 'Projetos de interesse',
};
export const surveyDateTime = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
});

export function surveyQuestionLabel(id: string) {
  return questionLabels[id] || id;
}

export function surveyCsvCell(value: string) {
  const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}
