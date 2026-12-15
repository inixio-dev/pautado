// SPDX-License-Identifier: AGPL-3.0-only
try {
  const theme = localStorage.getItem('pautado.theme');
  if (theme === 'dark' || (!theme && matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark');
  }
} catch {}
