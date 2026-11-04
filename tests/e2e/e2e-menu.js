// Menu agrupado: abre uma tela pelo menu lateral como a pessoa faria — abre o menu (se estiver fechado ou por cima, na
// tela estreita), abre o grupo (e o subgrupo) da tela e clica no item. Os testes que só conferem se o item existe continuam
// usando o papel "link" no <nav> (item sem permissão não é desenhado).
import { expect } from '@playwright/test';

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** O <nav> do menu principal. */
export const mainMenu = (page) => page.getByRole('navigation', { name: 'Menu principal' });

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} name nome da tela no menu
 * @param {{ exact?: boolean, tap?: boolean }} [options] exact: nome exato (ex.: "Usuários" × "Grupos de usuários")
 */
export async function openFromMenu(page, name, { exact = false, tap = false } = {}) {
  const press = (locator) => (tap ? locator.tap() : locator.click());
  const button = page.locator('.pf-menu-button');
  if ((await button.getAttribute('aria-expanded')) !== 'true') await press(button);
  const nav = mainMenu(page);
  const link = nav.getByRole('link', { name, exact });
  const label = exact ? new RegExp(`^${escape(name)}$`) : name;
  // até 3 níveis: abre, de fora para dentro, os grupos fechados que contêm o item
  for (let level = 0; level < 3 && !(await link.isVisible()); level += 1) {
    const closed = nav
      .locator('li.pf-menu-group', { has: page.locator('a.pf-menu-link .pf-menu-label', { hasText: label }) })
      .locator(':scope > button[aria-expanded="false"]')
      .first();
    if ((await closed.count()) === 0) break;
    await press(closed);
  }

  await expect(link).toBeVisible();
  await press(link);
}
