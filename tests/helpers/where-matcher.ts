// tests/helpers/where-matcher.ts — Évalue un `where` de Prisma sur des lignes en mémoire
// Les requêtes SQL ne sont pas exécutées (limite assumée, architecture §7) : pour les bornes d'un créneau,
// on rejoue ici la clause sur de vraies dates. Opérateurs couverts : égalité, null, lt, lte, gt, gte, not, in,
// OR / AND, et, sur une relation à plusieurs (un tableau de lignes, comme `passengers`), some / none / every.
// Comme en SQL, une comparaison avec null est fausse.

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

const isDate = (value: unknown): value is Date => value instanceof Date;
const same = (a: unknown, b: unknown) => (isDate(a) && isDate(b) ? a.getTime() === b.getTime() : a === b);
const compare = (a: unknown, b: unknown) => (isDate(a) && isDate(b) ? a.getTime() - b.getTime() : (a as number) - (b as number));

/** Les lignes d'une relation à plusieurs ; une relation absente de la ligne de test est vide. */
const relatedRows = (value: unknown): Row[] => (Array.isArray(value) ? (value as Row[]) : []);

function matchesCondition(value: unknown, condition: unknown): boolean {
  if (condition === null || typeof condition !== "object" || isDate(condition)) return same(value, condition);

  return Object.entries(condition as Row).every(([operator, arg]) => {
    if (operator === "not") return !matchesCondition(value, arg);
    if (operator === "in") return (arg as unknown[]).some((item) => same(value, item));
    if (operator === "some") return relatedRows(value).some((item) => matchesWhere(item, arg as Where));
    if (operator === "none") return !relatedRows(value).some((item) => matchesWhere(item, arg as Where));
    if (operator === "every") return relatedRows(value).every((item) => matchesWhere(item, arg as Where));
    if (value === null || value === undefined) return false;
    switch (operator) {
      case "lt":
        return compare(value, arg) < 0;
      case "lte":
        return compare(value, arg) <= 0;
      case "gt":
        return compare(value, arg) > 0;
      case "gte":
        return compare(value, arg) >= 0;
      default:
        throw new Error(`Opérateur non géré par le test : ${operator}`);
    }
  });
}

export function matchesWhere(row: Row, where: Where | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, condition]) => {
    if (key === "OR") return (condition as Where[]).some((branch) => matchesWhere(row, branch));
    if (key === "AND") return (condition as Where[]).every((branch) => matchesWhere(row, branch));
    return matchesCondition(row[key], condition);
  });
}

/** Une implémentation de `findFirst` ou `findMany` qui filtre `rows` par le `where` reçu. */
export const findFirstIn = (rows: Row[]) => async ({ where }: { where?: Where }) =>
  rows.find((row) => matchesWhere(row, where)) ?? null;
export const findManyIn = (rows: Row[]) => async ({ where }: { where?: Where } = {}) =>
  rows.filter((row) => matchesWhere(row, where));

/** Un sens de tri : « asc », « desc », ou `{ sort, nulls }` (où vont les valeurs nulles). */
type SortDirection = "asc" | "desc" | { sort: "asc" | "desc"; nulls?: "first" | "last" };
type OrderBy = Record<string, SortDirection>;

/** Le sens et la place des nulles ; sans `nulls`, comme PostgreSQL : en dernier en « asc », en premier en « desc ». */
function readDirection(direction: SortDirection): { sort: "asc" | "desc"; nulls: "first" | "last" } {
  const sort = typeof direction === "string" ? direction : direction?.sort;
  if (sort !== "asc" && sort !== "desc") throw new Error(`Tri non géré par le test : ${JSON.stringify(direction)}`);
  const nulls = typeof direction === "string" ? undefined : direction.nulls;
  if (nulls !== undefined && nulls !== "first" && nulls !== "last") throw new Error(`Tri non géré par le test : ${JSON.stringify(direction)}`);
  return { sort, nulls: nulls ?? (sort === "asc" ? "last" : "first") };
}

const isNull = (value: unknown) => value === null || value === undefined;

/**
 * Comme `findManyIn`, mais applique aussi `orderBy` (une clé ou une liste de clés, sens « asc » ou « desc », ou
 * `{ sort, nulls }`) et `take` : pour un service qui prend le premier d'une liste triée, l'ordre des lignes de test
 * ne doit pas décider.
 */
export const findManyOrderedIn =
  (rows: Row[]) =>
  async ({ where, orderBy, take }: { where?: Where; orderBy?: OrderBy | OrderBy[]; take?: number } = {}) => {
    const keys = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : [])
      .flatMap((order) => Object.entries(order))
      .map(([key, direction]) => [key, readDirection(direction)] as const);
    const sorted = rows
      .filter((row) => matchesWhere(row, where))
      .sort((a, b) => {
        for (const [key, { sort, nulls }] of keys) {
          const [aNull, bNull] = [isNull(a[key]), isNull(b[key])];
          if (aNull && bNull) continue;
          if (aNull || bNull) return (aNull ? -1 : 1) * (nulls === "first" ? 1 : -1);
          const difference = compare(a[key], b[key]);
          if (difference !== 0) return sort === "asc" ? difference : -difference;
        }
        return 0;
      });
    return take === undefined ? sorted : sorted.slice(0, take);
  };

/** Comme `findFirstIn`, mais le premier selon `orderBy` (ce que fait Prisma), et non selon l'ordre des lignes de test. */
export const findFirstOrderedIn =
  (rows: Row[]) =>
  async (args: { where?: Where; orderBy?: OrderBy | OrderBy[] } = {}) =>
    (await findManyOrderedIn(rows)({ ...args, take: 1 }))[0] ?? null;
