'use strict';

/* ---------- Constants ---------- */
const STORAGE_KEY = 'transactions';
const THEME_KEY = 'theme';
const RATES_URL = 'https://open.er-api.com/v6/latest/INR';
const CATEGORIES = {
  income: ['Salary', 'Pocket money', 'Freelance', 'Scholarship', 'Other'],
  expense: ['Food', 'Travel', 'Education', 'Shopping', 'Bills', 'Entertainment', 'Other'],
};
const FIELDS = ['description', 'amount', 'type', 'category', 'date'];

/* ---------- DOM helpers ---------- */
const $ = (selector) => document.querySelector(selector);

const createElement = (tag, className = '', text = '') => {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text; // textContent keeps user input from running as HTML
  return element;
};

const form = $('#transaction-form');

/* ---------- Storage (may be blocked, so always use try/catch) ---------- */
const readStorage = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeStorage = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.warn('Could not save data:', error);
  }
};

const loadTransactions = () => {
  try {
    const saved = JSON.parse(readStorage(STORAGE_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
};

/* ---------- State ---------- */
let transactions = loadTransactions();
let editingId = null;
let rates = null;

/* ---------- Formatting ---------- */
const formatMoney = (value, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(value);

const formatDate = (isoDate) =>
  new Date(`${isoDate}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
  });

const getToday = () => {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
};

/* ---------- Calculations ---------- */
// Add in paise (whole numbers) to avoid errors like 0.1 + 0.2 = 0.30000000000000004
const sumPaise = (list) => list.reduce((total, { amount }) => total + Math.round(amount * 100), 0);

const getTotals = () => {
  const income = sumPaise(transactions.filter(({ type }) => type === 'income'));
  const expense = sumPaise(transactions.filter(({ type }) => type === 'expense'));
  return { income: income / 100, expense: expense / 100, balance: (income - expense) / 100 };
};

/* ---------- Rendering ---------- */
const renderConverted = () => {
  const currency = $('#currency').value;
  const output = $('#converted');
  if (!currency || !rates) {
    output.textContent = '';
    return;
  }
  output.textContent = `≈ ${formatMoney(getTotals().balance * rates[currency], currency)}`;
};

const renderSummary = () => {
  const { income, expense, balance } = getTotals();
  $('#total-income').textContent = formatMoney(income);
  $('#total-expense').textContent = formatMoney(expense);
  $('#balance').textContent = formatMoney(balance);
  $('#balance').classList.toggle('expense', balance < 0);
  renderConverted();
};

const createActionButton = (action, label, description) => {
  const button = createElement('button', 'btn btn-outline btn-small', label);
  button.type = 'button';
  button.dataset.action = action;
  button.setAttribute('aria-label', `${label} ${description}`);
  return button;
};

const createListItem = ({ id, description, amount, type, category, date }) => {
  const item = createElement('li', `transaction is-${type}`);
  item.dataset.id = id;

  const details = createElement('div', 'details');
  const typeName = type === 'income' ? 'Income' : 'Expense';
  details.append(
    createElement('strong', '', description),
    createElement('p', '', `${typeName} · ${category} · ${formatDate(date)}`),
  );

  const sign = type === 'income' ? '+' : '−';
  item.append(
    details,
    createElement('span', `value ${type}`, `${sign} ${formatMoney(amount)}`),
    createActionButton('edit', 'Edit', description),
    createActionButton('delete', 'Delete', description),
  );
  return item;
};

const getVisibleTransactions = () => {
  const selected = $('#filter-type').value;
  const query = $('#search').value.trim().toLowerCase();

  return transactions
    .filter(({ type }) => selected === 'all' || type === selected)
    .filter(({ description, category }) =>
      `${description} ${category}`.toLowerCase().includes(query))
    .sort((a, b) => b.date.localeCompare(a.date)); // newest first
};

const renderList = () => {
  const visible = getVisibleTransactions();
  $('#transaction-list').replaceChildren(...visible.map(createListItem));

  const emptyState = $('#empty-state');
  emptyState.hidden = visible.length > 0;
  emptyState.textContent = transactions.length === 0
    ? 'No transactions yet. Add your first one to get started! 💰'
    : 'No transactions match your filter.';
  $('#export-btn').disabled = transactions.length === 0;
};

const renderChart = () => {
  const expenses = transactions.filter(({ type }) => type === 'expense');
  const total = sumPaise(expenses);

  const rows = CATEGORIES.expense
    .map((name) => ({ name, paise: sumPaise(expenses.filter(({ category }) => category === name)) }))
    .filter(({ paise }) => paise > 0)
    .sort((a, b) => b.paise - a.paise)
    .map(({ name, paise }) => {
      const percent = Math.round((paise / total) * 100);
      const row = createElement('li');
      const bar = createElement('div', 'bar');
      const fill = createElement('span');
      fill.style.width = `${percent}%`;
      bar.setAttribute('aria-hidden', 'true');
      bar.append(fill);
      row.append(
        createElement('span', '', name),
        createElement('span', '', `${formatMoney(paise / 100)} (${percent}%)`),
        bar,
      );
      return row;
    });

  $('#chart').replaceChildren(...rows);
  $('#chart-empty').hidden = rows.length > 0;
};

const render = () => {
  renderSummary();
  renderList();
  renderChart();
};

const saveAndRender = () => {
  writeStorage(STORAGE_KEY, JSON.stringify(transactions));
  render();
};

/* ---------- Form ---------- */
const fillCategories = (type, selected = '') => {
  const names = CATEGORIES[type] ?? [];
  const placeholder = new Option(type ? 'Select category' : 'Select type first', '');
  form.elements.category.replaceChildren(placeholder, ...names.map((name) => new Option(name, name)));
  form.elements.category.value = selected;
};

const getFormData = () => {
  const { description, amount, type, category, date } = Object.fromEntries(new FormData(form));
  return { description: description.trim(), amount: Number(amount), type, category, date };
};

// Returns an object such as { amount: 'Amount must be...' }. Empty object means valid.
const validate = ({ description, amount, type, category, date }) => {
  const errors = {};
  if (!description) errors.description = 'Please enter a description.';
  if (form.elements.amount.value.trim() === '') {
    errors.amount = 'Please enter an amount.';
  } else if (!Number.isFinite(amount) || amount < 0.01) {
    errors.amount = 'Amount must be a positive number (at least 0.01).';
  }
  if (!type) errors.type = 'Please choose Income or Expense.';
  if (!category) errors.category = 'Please choose a category.';
  if (!date) errors.date = 'Please pick a valid date.';
  return errors;
};

const showErrors = (errors) => {
  FIELDS.forEach((name) => {
    $(`#${name}-error`).textContent = errors[name] ?? '';
    form.elements[name].setAttribute('aria-invalid', String(Boolean(errors[name])));
  });
};

const resetForm = () => {
  editingId = null;
  form.reset();
  fillCategories('');
  showErrors({});
  form.elements.date.value = getToday();
  $('#form-heading').textContent = 'Add transaction';
  $('#submit-btn').textContent = 'Add transaction';
  $('#cancel-btn').hidden = true;
};

const startEdit = (id) => {
  const transaction = transactions.find((entry) => entry.id === id);
  if (!transaction) return;

  const { description, amount, type, category, date } = transaction;
  editingId = id;
  showErrors({});
  form.elements.description.value = description;
  form.elements.amount.value = amount;
  form.elements.type.value = type;
  fillCategories(type, category);
  form.elements.date.value = date;

  $('#form-heading').textContent = 'Edit transaction';
  $('#submit-btn').textContent = 'Save changes';
  $('#cancel-btn').hidden = false;
  form.elements.description.focus();
};

const handleSubmit = (event) => {
  event.preventDefault();
  const data = getFormData();
  const errors = validate(data);
  showErrors(errors);

  const [firstInvalid] = Object.keys(errors);
  if (firstInvalid) {
    form.elements[firstInvalid].focus();
    return;
  }

  if (editingId) {
    transactions = transactions.map((entry) =>
      (entry.id === editingId ? { ...entry, ...data } : entry));
  } else {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    transactions = [...transactions, { id, ...data }];
  }

  resetForm();
  saveAndRender();
};

const handleListClick = (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;

  const { id } = button.closest('li').dataset;
  if (button.dataset.action === 'edit') {
    startEdit(id);
    return;
  }

  if (!window.confirm('Delete this transaction?')) return;
  transactions = transactions.filter((entry) => entry.id !== id);
  if (editingId === id) resetForm();
  saveAndRender();
};

/* ---------- CSV export ---------- */
const toCsvCell = (value) => {
  let text = String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`; // stop spreadsheets running it as a formula
  return `"${text.replaceAll('"', '""')}"`;
};

const exportCsv = () => {
  const header = ['Date', 'Description', 'Type', 'Category', 'Amount (INR)'];
  const rows = transactions.map(({ date, description, type, category, amount }) =>
    [date, description, type, category, amount]);
  const csv = [header, ...rows].map((row) => row.map(toCsvCell).join(',')).join('\r\n');

  // \uFEFF helps Excel read the file as UTF-8
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
  const link = createElement('a');
  link.href = url;
  link.download = 'transactions.csv';
  link.click();
  URL.revokeObjectURL(url);
};

/* ---------- Currency conversion (fetch + async/await) ---------- */
const handleCurrencyChange = async () => {
  const output = $('#converted');
  if (!$('#currency').value || rates) {
    renderConverted();
    return;
  }

  output.textContent = 'Fetching rate…';
  try {
    const response = await fetch(RATES_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (data.result !== 'success') throw new Error('Rate service error');
    ({ rates } = data);
    renderConverted();
  } catch (error) {
    console.error(error);
    output.textContent = 'Could not fetch the rate. Check your internet and choose again.';
    $('#currency').value = '';
  }
};

/* ---------- Theme ---------- */
const applyTheme = (theme) => {
  const isDark = theme === 'dark';
  document.body.classList.toggle('dark', isDark);
  $('#theme-toggle').textContent = isDark ? 'Light mode' : 'Dark mode';
  $('#theme-toggle').setAttribute('aria-pressed', String(isDark));
};

const toggleTheme = () => {
  const theme = document.body.classList.contains('dark') ? 'light' : 'dark';
  applyTheme(theme);
  writeStorage(THEME_KEY, theme);
};

/* ---------- Events and start-up ---------- */
form.addEventListener('submit', handleSubmit);
form.elements.type.addEventListener('change', (event) => fillCategories(event.target.value));
$('#cancel-btn').addEventListener('click', resetForm);
$('#transaction-list').addEventListener('click', handleListClick); // event delegation
$('#filter-type').addEventListener('change', renderList);
$('#search').addEventListener('input', renderList);
$('#export-btn').addEventListener('click', exportCsv);
$('#currency').addEventListener('change', handleCurrencyChange);
$('#theme-toggle').addEventListener('click', toggleTheme);

applyTheme(readStorage(THEME_KEY));
resetForm();
render();
