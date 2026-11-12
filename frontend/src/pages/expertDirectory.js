export function findExpertsByName(experts, query) {
  const searchTerm = normalize(query.trim());
  return experts.filter(({ name }) => normalize(name).includes(searchTerm));
}

function normalize(text) {
  return text.normalize("NFC").toLowerCase();
}
