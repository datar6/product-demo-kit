// Example flow for the bundled example app (node examples/site/serve.mjs).
// Real projects read credentials from flows/<project>/.env (see flows/example.env).
const EMAIL = process.env.DEMO_EMAIL || 'alex@example.com';
const PASSWORD = process.env.DEMO_PASSWORD || 'example-password';

// One line per step. A step lasts at least as long as its line.
export const narration = {
  'sign-in page': "Let's start on the sign in page.",
  email: 'I enter my work email.',
  password: 'Then the password.',
  submit: 'And sign in.',
  dashboard: 'The dashboard shows active projects and what is due this week.',
  projects: 'Below, every project has its current status.',
};

export async function setup(page) {
  await page.goto('/sign-in');
  await page.getByPlaceholder('Email address').waitFor();
}

export async function run(page, h, mark) {
  await mark('sign-in page');
  await h.pause(600);
  await mark('email');
  await h.type(page.getByPlaceholder('Email address'), EMAIL);
  await mark('password');
  await h.type(page.getByPlaceholder('Password'), PASSWORD);
  await mark('submit');
  await h.click(page.getByRole('button', { name: 'Sign in' }));
  await page.getByText('Active projects').waitFor();
  await mark('dashboard');
  await h.pause(600);
  await mark('projects');
  await h.reveal(page.getByText('Project 6'));
  await h.pause(800);
}
