// One Dev, told apart from a Dev of the same name in another product: "MON/echo".
export const devOf = (item: { product: string; dev: string }) => `${item.product}/${item.dev}`;
