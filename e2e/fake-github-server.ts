import {
  account,
  fakePullRequest,
  fakeRepository,
  fakeRun,
  FakeGitHub,
  minutesAgo,
  type FakeAccount,
  type FakeRepository,
} from '../apps/api/test/fake-github.js';

// Runs the simulated GitHub on its own, with extra addresses that browser tests use
// to set up a story and to make things happen.

const devsyncUrl = process.env.DEVSYNC_URL ?? '';
const people = new Map<string, FakeAccount>();
const stories = new Map<string, { repository: FakeRepository; installationId: number }>();

await FakeGitHub.start({
  port: Number(process.env.PORT),
  privateKey: process.env.PRIVATE_KEY ?? '',
  addRoutes: (app, fake) => {
    fake.callbackUrl = `${devsyncUrl}/api/v1/github/callback`;
    fake.browserUser = (req) => {
      const login = /github_login=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1] ?? '';
      const person = people.get(login);
      if (!person) throw new Error('Sign in to the simulated GitHub first');
      return person;
    };

    app.get('/control/health', (_req, res) => void res.json({ status: 'ok' }));

    /** Creates a person whose team has one private and one public repository. */
    app.post('/control/stories/:name', (req, res) => {
      const { name } = req.params;
      const person = account(name);
      const repository = fakeRepository(`${name}/app`, {
        private: true,
        collaborators: [person],
        pulls: [fakePullRequest({ title: 'Add dark mode', updated_at: minutesAgo(5) })],
        runs: [fakeRun({ display_title: 'Add dark mode', conclusion: 'success' })],
      });
      const { id } = fake.install(
        `${name}-team`,
        [person],
        [repository, fakeRepository(`${name}/website`)],
      );
      people.set(name, person);
      stories.set(name, { repository, installationId: id });
      res.status(204).end();
    });

    app.get('/control/sign-in/:name', (req, res) => {
      res.cookie('github_login', req.params.name).send('Signed in to the simulated GitHub');
    });

    /** Makes a run fail on the main branch and tells DevSync, as GitHub would. */
    app.post('/control/stories/:name/fail-run', async (req, res) => {
      const story = stories.get(req.params.name);
      if (!story) throw new Error('Unknown story');
      const run = fakeRun({ display_title: 'Break the build', conclusion: 'failure' });
      story.repository.runs.unshift(run);
      const { headers, body } = fake.event('workflow_run', {
        action: 'completed',
        installation: { id: story.installationId },
        repository: { id: story.repository.id },
        workflow_run: run,
      });
      const response = await fetch(`${devsyncUrl}/api/v1/webhooks/github`, {
        method: 'POST',
        headers,
        body,
      });
      res.json({ status: response.status });
    });
  },
});
