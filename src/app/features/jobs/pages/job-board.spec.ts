import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { JobOffer, JobOffersApiService } from '../data-access/job-offers-api.service';
import { JobBoard } from './job-board';

describe('JobBoard', () => {
  let deleteJobOffer = vi.fn(async (_id: string) => undefined);
  const testOffers: JobOffer[] = [
    ['1', 'Lidl Slovenská republika', 'Predavač / Pokladník', 'Bratislava · Ružinov', 1100, 1350],
    ['2', 'Reštaurácia Staré Mesto', 'Čašník / Servírka', 'Košice · Centrum', 900, 1050],
    ['3', 'Hotel Riverside', 'Samostatný kuchár', 'Poprad / Vysoké Tatry', 1500, 2000],
    ['4', 'Logistics Park', 'Skladník / Vodič', 'Senec', 1200, 1450],
    ['5', 'Sky Bar & Lounge', 'Barman', 'Bratislava', 1000, 1200],
    ['6', 'Penzion Pohoda', 'Úpratováčka / Chyžná', 'Banská Bystrica', 850, 950],
  ].map(([id, company, title, location, salaryMin, salaryMax]) => ({
    id: String(id),
    company: String(company),
    title: String(title),
    location: String(location),
    type: 'Plný úväzok',
    remote: 'Plný úväzok',
    salaryMin: Number(salaryMin),
    salaryMax: Number(salaryMax),
    date: 'Zverejnené dnes',
    ownerUid: 'test-user',
    letter: String(company).charAt(0),
    color: '',
    favorite: false,
  }));

  beforeEach(async () => {
    deleteJobOffer = vi.fn(async (_id: string) => undefined);
    await TestBed.configureTestingModule({
      imports: [JobBoard],
      providers: [
        {
          provide: JobOffersApiService,
          useValue: {
            getJobOffers: async () => testOffers,
            createJobOffer: async () => testOffers[0],
            deleteJobOffer,
          },
        },
      ],
    })
      .compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(JobBoard);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should open the sign-in dialog from the profile button', async () => {
    const fixture = TestBed.createComponent(JobBoard);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    compiled.querySelector<HTMLButtonElement>('.profile-button')?.click();
    fixture.detectChanges();

    expect(compiled.querySelector('[role="dialog"]')?.textContent).toContain('Vitaj späť');
  });

  it('should open a job detail with an application form', async () => {
    const fixture = TestBed.createComponent(JobBoard);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    compiled.querySelector<HTMLButtonElement>('.detail-button')?.click();
    fixture.detectChanges();

    const dialog = compiled.querySelector('[aria-labelledby="job-detail-title"]');
    expect(dialog?.textContent).toContain('Predavač / Pokladník');
    expect(dialog?.querySelector('input[type="file"]')?.getAttribute('accept')).toBe(
      '.pdf,.doc,.docx',
    );
    expect(dialog?.textContent).toContain('Odoslať žiadosť');
  });

  it('should filter job offers by city regardless of case or accents', async () => {
    const fixture = TestBed.createComponent(JobBoard);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    const locationInput = compiled.querySelectorAll<HTMLInputElement>('.field input')[1];

    locationInput.value = 'bratislava';
    locationInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    compiled.querySelector<HTMLButtonElement>('.primary-button')?.click();
    fixture.detectChanges();

    const titles = Array.from(compiled.querySelectorAll('.job-title')).map((element) =>
      element.textContent?.trim(),
    );
    expect(titles).toEqual(['Predavač / Pokladník', 'Barman']);
    expect(compiled.querySelector('.count-badge')?.textContent).toContain('2');

    locationInput.value = 'kosice';
    locationInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    compiled.querySelector<HTMLButtonElement>('.primary-button')?.click();
    fixture.detectChanges();

    const accentlessTitles = Array.from(compiled.querySelectorAll('.job-title')).map((element) =>
      element.textContent?.trim(),
    );
    expect(accentlessTitles).toEqual(['Čašník / Servírka']);
  });

  it('should filter offers that overlap the selected salary range', async () => {
    const fixture = TestBed.createComponent(JobBoard);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    const inputs = compiled.querySelectorAll<HTMLInputElement>('.field input');

    inputs[2].value = '1300';
    inputs[2].dispatchEvent(new Event('input'));
    inputs[3].value = '1600';
    inputs[3].dispatchEvent(new Event('input'));
    fixture.detectChanges();
    compiled.querySelector<HTMLButtonElement>('.primary-button')?.click();
    fixture.detectChanges();

    const titles = Array.from(compiled.querySelectorAll('.job-title')).map((element) =>
      element.textContent?.trim(),
    );
    expect(titles).toEqual(['Predavač / Pokladník', 'Samostatný kuchár', 'Skladník / Vodič']);
  });

  it('should reject an inverted salary range and leave filters unchanged', async () => {
    const fixture = TestBed.createComponent(JobBoard);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    const inputs = compiled.querySelectorAll<HTMLInputElement>('.field input');

    inputs[2].value = '1600';
    inputs[2].dispatchEvent(new Event('input'));
    inputs[3].value = '1300';
    inputs[3].dispatchEvent(new Event('input'));
    fixture.detectChanges();
    compiled.querySelector<HTMLButtonElement>('.primary-button')?.click();
    fixture.detectChanges();

    expect(compiled.querySelector('.search-error')?.textContent).toContain(
      'Minimálna mzda nemôže byť vyššia',
    );
    expect(compiled.querySelectorAll('.job-card').length).toBe(6);
  });

  it('should clear search filters and restore all job offers', async () => {
    const fixture = TestBed.createComponent(JobBoard);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    const locationInput = compiled.querySelectorAll<HTMLInputElement>('.field input')[1];

    locationInput.value = 'Košice';
    locationInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    compiled.querySelector<HTMLButtonElement>('.primary-button')?.click();
    fixture.detectChanges();
    compiled.querySelector<HTMLButtonElement>('.secondary-button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(compiled.querySelectorAll('.job-card').length).toBe(6);
    expect(locationInput.value).toBe('');
  });

  it('should not delete a job offer when confirmation is cancelled', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const fixture = TestBed.createComponent(JobBoard);
    await fixture.whenStable();
    const removeJob = Reflect.get(fixture.componentInstance, 'removeJob');

    await Reflect.apply(removeJob, fixture.componentInstance, [testOffers[0]]);

    expect(confirm).toHaveBeenCalledWith(
      'Naozaj chceš vymazať pracovnú ponuku „Predavač / Pokladník“?',
    );
    expect(deleteJobOffer).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it('should delete a job offer after confirmation', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fixture = TestBed.createComponent(JobBoard);
    await fixture.whenStable();
    const removeJob = Reflect.get(fixture.componentInstance, 'removeJob');

    await Reflect.apply(removeJob, fixture.componentInstance, [testOffers[0]]);

    expect(deleteJobOffer).toHaveBeenCalledWith('1');
    expect(fixture.componentInstance.jobs()).toHaveLength(5);
    confirm.mockRestore();
  });
});
