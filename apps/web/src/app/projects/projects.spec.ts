// SPDX-License-Identifier: AGPL-3.0-only
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { DEFAULT_QC_RULES } from '@pautado/subtitles';
import { SESSION_STORAGE_KEY } from '../auth/session';
import { ApiService } from '../core/api';
import type { Media, Project, ProjectRole } from '../core/models';
import { ProjectContext } from './project-context';
import { ProjectList } from './project-list';
import { ProjectMedia, groupMedia } from './project-media';
import { ProjectMembers } from './project-members';
import { ProjectPage } from './project-page';
import { ProjectSettings } from './project-settings';

function project(role: ProjectRole = 'owner', extra: Partial<Project> = {}): Project {
  return {
    id: 'p1',
    name: 'Demo series',
    description: 'A test project',
    qcRules: DEFAULT_QC_RULES,
    members: [
      { userId: 'me', displayName: 'Me', email: 'me@example.com', role },
      { userId: 'ana', displayName: 'Ana', email: 'ana@example.com', role: 'translator' },
    ],
    ...extra,
  };
}

function signIn() {
  localStorage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify({
      expiresAt: Date.now() + 60_000,
      user: { id: 'me', email: 'me@example.com', displayName: 'Me' },
    }),
  );
}

async function settle(fixture: ComponentFixture<unknown>) {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
}

const inDocument = (selector: string) => document.querySelector<HTMLElement>(selector);
const buttonIn = (root: ParentNode, text: string) =>
  [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
function fill(selector: string, value: string) {
  const input = inDocument(selector) as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

let api: Record<string, ReturnType<typeof vi.fn>>;
let navigate: ReturnType<typeof vi.spyOn>;

function setup(component: unknown, providers: unknown[] = []) {
  signIn();
  TestBed.configureTestingModule({
    imports: [component as never],
    providers: [
      provideRouter([]),
      { provide: ApiService, useValue: api },
      ...(providers as never[]),
    ],
  });
  const router = TestBed.inject(Router);
  navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
}

afterEach(() => {
  localStorage.clear();
  document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
});

describe('groupMedia', () => {
  const media = (id: string, title: string, group?: string, order?: number): Media => ({
    id,
    projectId: 'p1',
    title,
    group,
    order,
  });

  it('groups by name and sorts by number, then title', () => {
    const groups = groupMedia([
      media('1', 'Film', undefined),
      media('2', 'Episode 10', 'Season 2', 10),
      media('3', 'Episode 2', 'Season 2', 2),
      media('4', 'Pilot', 'Season 10', 1),
      media('5', 'Special', 'Season 2'),
    ]);
    expect(groups.map((g) => [g.name, g.items.map((m) => m.title)])).toEqual([
      ['', ['Film']],
      ['Season 2', ['Episode 2', 'Episode 10', 'Special']],
      ['Season 10', ['Pilot']],
    ]);
  });
});

describe('ProjectList', () => {
  beforeEach(() => {
    api = {
      projects: vi.fn().mockResolvedValue([project('reviewer')]),
      createProject: vi.fn().mockResolvedValue(project('owner', { id: 'p2' })),
    };
  });

  it('lists my projects with my role', async () => {
    setup(ProjectList);
    const fixture = TestBed.createComponent(ProjectList);
    await settle(fixture);
    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).toContain('Demo series');
    expect(text).toContain('Reviewer');
    expect(text).toContain('2 members');
  });

  it('invites to create the first project', async () => {
    api['projects'].mockResolvedValue([]);
    setup(ProjectList);
    const fixture = TestBed.createComponent(ProjectList);
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No projects yet');
  });

  it('creates a project and opens it', async () => {
    setup(ProjectList);
    const fixture = TestBed.createComponent(ProjectList);
    await settle(fixture);
    buttonIn(fixture.nativeElement, 'New project')!.click();
    await settle(fixture);

    buttonIn(document, 'Create project')!.click();
    await settle(fixture);
    expect(api['createProject']).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Give the project a name.');

    fill('#project-name', '  Doctor Who  ');
    buttonIn(document, 'Create project')!.click();
    await settle(fixture);
    expect(api['createProject']).toHaveBeenCalledWith({
      name: 'Doctor Who',
      description: undefined,
    });
    expect(navigate).toHaveBeenCalledWith(['/projects', 'p2']);
  });

  it('shows why a project could not be created', async () => {
    api['createProject'].mockRejectedValue(
      new HttpErrorResponse({ status: 400, error: { message: ['name is too long'] } }),
    );
    setup(ProjectList);
    const fixture = TestBed.createComponent(ProjectList);
    await settle(fixture);
    buttonIn(fixture.nativeElement, 'New project')!.click();
    await settle(fixture);
    fill('#project-name', 'X');
    buttonIn(document, 'Create project')!.click();
    await settle(fixture);
    expect(document.body.textContent).toContain('name is too long');
  });
});

describe('ProjectPage', () => {
  async function render(role: ProjectRole) {
    api = {
      project: vi.fn().mockResolvedValue(project(role)),
      mediaList: vi.fn().mockResolvedValue([]),
    };
    setup(ProjectPage);
    const fixture = TestBed.createComponent(ProjectPage);
    fixture.componentRef.setInput('projectId', 'p1');
    await settle(fixture);
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the project and the settings tab to owners', async () => {
    const element = await render('owner');
    expect(element.querySelector('h1')?.textContent).toBe('Demo series');
    expect(element.textContent).toContain('A test project');
    expect([...element.querySelectorAll('nav a')].map((a) => a.textContent?.trim())).toEqual([
      'Projects',
      'Media',
      'Members',
      'Settings',
    ]);
  });

  it('hides the settings tab from everyone else', async () => {
    const element = await render('translator');
    expect(element.textContent).not.toContain('Settings');
  });

  it('explains when the project cannot be opened', async () => {
    api = {
      project: vi
        .fn()
        .mockRejectedValue(
          new HttpErrorResponse({ status: 404, error: { message: 'Project not found' } }),
        ),
    };
    setup(ProjectPage);
    const fixture = TestBed.createComponent(ProjectPage);
    fixture.componentRef.setInput('projectId', 'p1');
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'This project does not exist or you are not a member.',
    );
  });
});

describe('project tabs', () => {
  function withContext(component: unknown, role: ProjectRole = 'owner') {
    setup(component, [ProjectContext]);
    TestBed.inject(ProjectContext).project.set(project(role));
    const fixture = TestBed.createComponent(component as never) as ComponentFixture<unknown>;
    return fixture;
  }

  describe('ProjectMedia', () => {
    beforeEach(() => {
      api = {
        mediaList: vi
          .fn()
          .mockResolvedValue([
            { id: 'm1', projectId: 'p1', title: 'Pilot', group: 'Season 1', order: 1 },
          ]),
        createMedia: vi.fn().mockResolvedValue({}),
        updateMedia: vi.fn().mockResolvedValue({}),
        deleteMedia: vi.fn().mockResolvedValue(undefined),
      };
    });

    it('lists media by group', async () => {
      const fixture = withContext(ProjectMedia);
      await settle(fixture);
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('h2')?.textContent).toBe('Season 1');
      expect(element.querySelector('a')?.textContent?.trim()).toBe('Pilot');
    });

    it('adds media', async () => {
      const fixture = withContext(ProjectMedia);
      await settle(fixture);
      buttonIn(fixture.nativeElement, 'Add media')!.click();
      await settle(fixture);
      fill('#media-title', 'Episode 2');
      fill('#media-group', 'Season 1');
      fill('#media-order', '2');
      buttonIn(document, 'Save')!.click();
      await settle(fixture);
      expect(api['createMedia']).toHaveBeenCalledWith('p1', {
        title: 'Episode 2',
        group: 'Season 1',
        order: 2,
      });
      expect(api['mediaList']).toHaveBeenCalledTimes(2);
    });

    it('edits media and can clear its group', async () => {
      const fixture = withContext(ProjectMedia);
      await settle(fixture);
      buttonIn(fixture.nativeElement, 'Edit')!.click();
      await settle(fixture);
      expect((inDocument('#media-title') as HTMLInputElement).value).toBe('Pilot');
      fill('#media-group', '');
      fill('#media-order', '');
      buttonIn(document, 'Save')!.click();
      await settle(fixture);
      expect(api['updateMedia']).toHaveBeenCalledWith('m1', {
        title: 'Pilot',
        group: '',
        order: undefined,
      });
    });

    it('deletes media after confirming', async () => {
      const fixture = withContext(ProjectMedia);
      await settle(fixture);
      buttonIn(fixture.nativeElement, 'Delete')!.click();
      await settle(fixture);
      expect(document.body.textContent).toContain('Delete “Pilot”?');
      buttonIn(document.querySelector('.cdk-overlay-container')!, 'Delete')!.click();
      await settle(fixture);
      expect(api['deleteMedia']).toHaveBeenCalledWith('m1');
    });

    it('is read-only for translators', async () => {
      const fixture = withContext(ProjectMedia, 'translator');
      await settle(fixture);
      const element = fixture.nativeElement as HTMLElement;
      expect(buttonIn(element, 'Add media')).toBeUndefined();
      expect(buttonIn(element, 'Delete')).toBeUndefined();
    });
  });

  describe('ProjectMembers', () => {
    beforeEach(() => {
      api = {
        invitations: vi.fn().mockResolvedValue([]),
        addMember: vi.fn(),
        updateMember: vi.fn(),
        removeMember: vi.fn().mockResolvedValue(undefined),
      };
    });

    it('adds a member', async () => {
      const updated = project('owner');
      updated.members.push({
        userId: 'bea',
        displayName: 'Bea',
        email: 'bea@example.com',
        role: 'reviewer',
      });
      api['addMember'].mockResolvedValue(updated);
      const fixture = withContext(ProjectMembers);
      await settle(fixture);
      const element = fixture.nativeElement as HTMLElement;
      fill('#member-email', 'bea@example.com');
      const role = element.querySelector<HTMLSelectElement>(
        'select[aria-label="Role of the new member"]',
      )!;
      role.value = 'reviewer';
      role.dispatchEvent(new Event('change'));
      buttonIn(element, 'Add')!.click();
      await settle(fixture);
      expect(api['addMember']).toHaveBeenCalledWith('p1', 'bea@example.com', 'reviewer');
      expect(element.textContent).toContain('Bea');
    });

    it('shows why a member could not be added', async () => {
      api['addMember'].mockRejectedValue(
        new HttpErrorResponse({ status: 404, error: { message: 'No account uses that email' } }),
      );
      const fixture = withContext(ProjectMembers);
      await settle(fixture);
      fill('#member-email', 'nobody@example.com');
      buttonIn(fixture.nativeElement, 'Add')!.click();
      await settle(fixture);
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'No account uses that email',
      );
    });

    it('puts the old role back when a change fails', async () => {
      api['updateMember'].mockRejectedValue(
        new HttpErrorResponse({ status: 409, error: { message: 'A project needs an owner' } }),
      );
      const fixture = withContext(ProjectMembers);
      await settle(fixture);
      const select = (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
        'select[aria-label="Role of Ana"]',
      )!;
      select.value = 'owner';
      select.dispatchEvent(new Event('change'));
      await settle(fixture);
      expect(api['updateMember']).toHaveBeenCalledWith('p1', 'ana', 'owner');
      expect(select.value).toBe('translator');
    });

    it('removes a member after confirming', async () => {
      const fixture = withContext(ProjectMembers);
      await settle(fixture);
      buttonIn(fixture.nativeElement, 'Remove')!.click();
      await settle(fixture);
      expect(document.body.textContent).toContain('Remove Ana?');
      buttonIn(document.querySelector('.cdk-overlay-container')!, 'Remove')!.click();
      await settle(fixture);
      expect(api['removeMember']).toHaveBeenCalledWith('p1', 'ana');
      expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('ana@example.com');
    });

    it('lets a translator leave and nothing else', async () => {
      const fixture = withContext(ProjectMembers, 'translator');
      await settle(fixture);
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('select')).toBeNull();
      expect(buttonIn(element, 'Remove')).toBeUndefined();
      buttonIn(element, 'Leave')!.click();
      await settle(fixture);
      buttonIn(document.querySelector('.cdk-overlay-container')!, 'Leave')!.click();
      await settle(fixture);
      expect(api['removeMember']).toHaveBeenCalledWith('p1', 'me');
      expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/projects');
    });
  });

  describe('ProjectSettings', () => {
    beforeEach(() => {
      api = {
        updateProject: vi.fn(async (_id: string, input: Partial<Project>) => ({
          ...project('owner'),
          ...input,
        })),
        deleteProject: vi.fn().mockResolvedValue(undefined),
      };
    });

    it('saves the name and the subtitling rules', async () => {
      const fixture = withContext(ProjectSettings);
      await settle(fixture);
      expect((inDocument('#settings-name') as HTMLInputElement).value).toBe('Demo series');
      fill('#settings-name', 'Renamed');
      fill('#rule-maxCpl', '37');
      await settle(fixture);
      buttonIn(fixture.nativeElement, 'Save changes')!.click();
      await settle(fixture);
      expect(api['updateProject']).toHaveBeenCalledWith('p1', {
        name: 'Renamed',
        description: 'A test project',
        qcRules: { ...DEFAULT_QC_RULES, maxCpl: 37 },
      });
      expect(TestBed.inject(ProjectContext).project()?.name).toBe('Renamed');
    });

    it('rejects rules out of range', async () => {
      const fixture = withContext(ProjectSettings);
      await settle(fixture);
      fill('#rule-maxLines', '0');
      await settle(fixture);
      buttonIn(fixture.nativeElement, 'Save changes')!.click();
      await settle(fixture);
      expect(api['updateProject']).not.toHaveBeenCalled();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Enter a whole number from 1 to 10.',
      );
    });

    it('restores the default rules', async () => {
      const fixture = withContext(ProjectSettings);
      await settle(fixture);
      fill('#rule-maxCps', '25');
      buttonIn(fixture.nativeElement, 'Use defaults')!.click();
      await settle(fixture);
      expect((inDocument('#rule-maxCps') as HTMLInputElement).value).toBe('17');
    });

    it('deletes the project after confirming', async () => {
      const fixture = withContext(ProjectSettings);
      await settle(fixture);
      buttonIn(fixture.nativeElement, 'Delete project')!.click();
      await settle(fixture);
      buttonIn(document.querySelector('.cdk-overlay-container')!, 'Delete project')!.click();
      await settle(fixture);
      expect(api['deleteProject']).toHaveBeenCalledWith('p1');
      expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/projects');
    });
  });
});
