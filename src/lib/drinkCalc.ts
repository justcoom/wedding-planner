import type { Guest } from './db'

/** Щедрые нормы на человека (свадьба — гуляют от души) */
export const DRINK_NORMS = {
  champagne: { per: 2, label: 'бут. 0,75' }, // 1 бутылка на 2 человек
  wine: { per: 1.5, label: 'бут. 0,75' }, // 1 бутылка на 1,5 человек
  strong: { per: 3, label: 'бут. 0,5' }, // 1 бутылка на 3 человек
  soft: { litersPer: 2.5, bottleLiters: 0.7 }, // 2,5 л на человека
}

export interface DrinkPurchase {
  name: string
  amount: number
  unit: string
}

/** Расчёт закупки по выборам гостей, которые придут */
export function drinkPurchase(coming: Guest[]): DrinkPurchase[] {
  if (coming.length === 0) return []
  const picked = (name: string) =>
    coming.filter((g) => (g.rsvp_drinks ?? []).includes(name)).length

  const champagne = picked('шампанское')
  const white = picked('вино белое')
  const red = picked('вино красное')
  const strong = picked('виски') + picked('самогон/водка')
  const soft = picked('безалкогольные напитки')

  const res: DrinkPurchase[] = []
  const ceil = (n: number) => Math.ceil(n - 0.001)

  if (champagne) res.push({ name: 'Шампанское', amount: ceil(champagne / DRINK_NORMS.champagne.per), unit: DRINK_NORMS.champagne.label })
  if (white) res.push({ name: 'Вино белое', amount: ceil(white / DRINK_NORMS.wine.per), unit: DRINK_NORMS.wine.label })
  if (red) res.push({ name: 'Вино красное', amount: ceil(red / DRINK_NORMS.wine.per), unit: DRINK_NORMS.wine.label })
  if (strong) res.push({ name: 'Крепкое (виски/водка)', amount: ceil(strong / DRINK_NORMS.strong.per), unit: DRINK_NORMS.strong.label })
  if (soft) res.push({ name: 'Безалкогольное', amount: ceil((soft * DRINK_NORMS.soft.litersPer) / DRINK_NORMS.soft.bottleLiters), unit: 'бут. 0,7' })

  return res
}
