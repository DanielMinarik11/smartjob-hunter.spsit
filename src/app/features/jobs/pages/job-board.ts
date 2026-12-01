import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FirebaseAuthService } from '../../auth/data-access/firebase-auth.service';
import { JobOffer, JobOffersApiService } from '../data-access/job-offers-api.service';

function normalizeSearchValue(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
}

@Component({
  selector: 'app-job-board',
  imports: [CommonModule, FormsModule],
  styleUrl: './job-board.css',
  templateUrl: './job-board.html',
})
export class JobBoard {
  readonly auth = inject(FirebaseAuthService);
  private readonly jobOffersApi = inject(JobOffersApiService);
  readonly jobs = signal<JobOffer[]>([]);
  readonly jobsLoading = signal(true);
  readonly jobsError = signal('');
  readonly jobError = signal('');
  readonly filteredJobs = computed(() => {
    const filters = this.appliedFilters();
    const title = normalizeSearchValue(filters.title);
    const location = normalizeSearchValue(filters.location);

    return this.jobs().filter((job) => {
      const matchesTitle = !title || normalizeSearchValue(job.title).includes(title);
      const matchesLocation =
        !location || normalizeSearchValue(job.location).includes(location);
      const matchesMinimum =
        filters.salaryMin === null || job.salaryMax >= filters.salaryMin;
      const matchesMaximum =
        filters.salaryMax === null || job.salaryMin <= filters.salaryMax;

      return matchesTitle && matchesLocation && matchesMinimum && matchesMaximum;
    });
  });
  readonly jobFormOpen = signal(false);
  readonly authDialogOpen = signal(false);
  readonly profileDialogOpen = signal(false);
  readonly selectedJob = signal<JobOffer | null>(null);
  readonly selectedCv = signal<File | null>(null);
  readonly applicationBusy = signal(false);
  readonly applicationError = signal('');
  readonly applicationNotice = signal('');
  readonly editingProfile = signal(false);
  readonly authMode = signal<'login' | 'register'>('login');
  readonly authBusy = signal(false);
  readonly authError = signal('');
  readonly authNotice = signal('');

  readonly authForm = {
    name: '',
    email: '',
    password: '',
  };

  readonly profileName = signal('');

  protected readonly searchFilters = {
    title: '',
    location: '',
    salaryMin: '',
    salaryMax: '',
  };
  protected readonly appliedFilters = signal({
    title: '',
    location: '',
    salaryMin: null as number | null,
    salaryMax: null as number | null,
  });
  protected readonly searchError = signal('');

  readonly jobForm = {
    company: '',
    title: '',
    location: '',
    salaryMin: '',
    salaryMax: '',
    type: 'Plný úväzok',
    remote: 'Plný úväzok',
  };

  constructor() {
    void this.loadJobOffers();
  }

  private async loadJobOffers(): Promise<void> {
    this.jobsLoading.set(true);
    this.jobsError.set('');
    try {
      this.jobs.set(await this.jobOffersApi.getJobOffers());
    } catch (error) {
      this.jobsError.set(this.jobOffersApi.errorMessage(error));
    } finally {
      this.jobsLoading.set(false);
    }
  }

  protected retryLoadingJobs(): void {
    void this.loadJobOffers();
  }

  protected toggleFavorite(id: string): void {
    const nextJobs = this.jobs().map((job) =>
      job.id === id ? { ...job, favorite: !job.favorite } : job,
    );
    this.jobs.set(nextJobs);
  }

  protected async removeJob(job: JobOffer): Promise<void> {
    const confirmed = window.confirm(
      `Naozaj chceš vymazať pracovnú ponuku „${job.title}“?`,
    );
    if (!confirmed) {
      return;
    }

    this.jobError.set('');
    try {
      await this.jobOffersApi.deleteJobOffer(job.id);
      this.jobs.set(this.jobs().filter((currentJob) => currentJob.id !== job.id));
    } catch (error) {
      this.jobError.set(this.jobOffersApi.errorMessage(error));
    }
  }

  protected toggleForm(): void {
    this.jobFormOpen.update((state) => !state);
  }

  protected async submitJob(): Promise<void> {
    const company = this.jobForm.company.trim();
    const title = this.jobForm.title.trim();
    const location = this.jobForm.location.trim() || 'Slovensko';
    const salaryMin = this.jobForm.salaryMin === '' ? 800 : Number(this.jobForm.salaryMin);
    const salaryMax =
      this.jobForm.salaryMax === '' ? salaryMin + 250 : Number(this.jobForm.salaryMax);

    if (!company || !title || salaryMin < 0 || salaryMax < salaryMin) {
      this.jobError.set('Skontroluj názov pozície a zadaný mzdový rozsah.');
      return;
    }

    this.jobError.set('');
    try {
      const job = await this.jobOffersApi.createJobOffer({
        company,
        title,
        location,
        type: this.jobForm.type,
        remote: this.jobForm.remote,
        salaryMin,
        salaryMax,
      });
      this.jobs.update((jobs) => [job, ...jobs]);
      this.jobForm.company = '';
      this.jobForm.title = '';
      this.jobForm.location = '';
      this.jobForm.salaryMin = '';
      this.jobForm.salaryMax = '';
      this.jobForm.type = 'Plný úväzok';
      this.jobForm.remote = 'Plný úväzok';
      this.jobFormOpen.set(false);
    } catch (error) {
      this.jobError.set(this.jobOffersApi.errorMessage(error));
    }
  }

  protected trackJob(index: number, job: JobOffer): string {
    return job.id;
  }

  protected openJobDetails(job: JobOffer): void {
    this.selectedJob.set(job);
    this.selectedCv.set(null);
    this.applicationError.set('');
    this.applicationNotice.set('');
  }

  protected closeJobDetails(): void {
    this.selectedJob.set(null);
    this.selectedCv.set(null);
    this.applicationError.set('');
    this.applicationNotice.set('');
  }

  protected selectCv(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.applicationError.set('');
    this.applicationNotice.set('');

    if (!file) {
      this.selectedCv.set(null);
      return;
    }

    const extension = file.name.split('.').pop()?.toLowerCase();
    if (!['pdf', 'doc', 'docx'].includes(extension ?? '')) {
      this.selectedCv.set(null);
      input.value = '';
      this.applicationError.set('Prilož životopis vo formáte PDF, DOC alebo DOCX.');
      return;
    }
    if (file.size === 0 || file.size > 10 * 1024 * 1024) {
      this.selectedCv.set(null);
      input.value = '';
      this.applicationError.set('Súbor musí mať veľkosť od 1 bajtu do 10 MB.');
      return;
    }

    this.selectedCv.set(file);
  }

  protected async applyToSelectedJob(): Promise<void> {
    const job = this.selectedJob();
    const cv = this.selectedCv();
    if (!job) {
      return;
    }
    if (!this.auth.user()) {
      this.applicationError.set('Pred odoslaním žiadosti sa prihlás.');
      return;
    }
    if (!cv) {
      this.applicationError.set('Najprv prilož svoj životopis.');
      return;
    }

    this.applicationBusy.set(true);
    this.applicationError.set('');
    this.applicationNotice.set('');
    try {
      await this.jobOffersApi.applyToJob(job.id, cv);
      this.selectedCv.set(null);
      this.applicationNotice.set('Žiadosť aj životopis boli odoslané.');
    } catch (error) {
      this.applicationError.set(this.jobOffersApi.errorMessage(error));
    } finally {
      this.applicationBusy.set(false);
    }
  }

  protected searchJobs(): void {
    const salaryMin =
      this.searchFilters.salaryMin === '' ? null : Number(this.searchFilters.salaryMin);
    const salaryMax =
      this.searchFilters.salaryMax === '' ? null : Number(this.searchFilters.salaryMax);

    if (
      (salaryMin !== null && (!Number.isFinite(salaryMin) || salaryMin < 0)) ||
      (salaryMax !== null && (!Number.isFinite(salaryMax) || salaryMax < 0))
    ) {
      this.searchError.set('Mzda musí byť nezáporné číslo.');
      return;
    }

    if (salaryMin !== null && salaryMax !== null && salaryMin > salaryMax) {
      this.searchError.set('Minimálna mzda nemôže byť vyššia ako maximálna mzda.');
      return;
    }

    this.searchError.set('');
    this.appliedFilters.set({
      title: this.searchFilters.title.trim(),
      location: this.searchFilters.location.trim(),
      salaryMin,
      salaryMax,
    });
  }

  protected clearFilters(): void {
    this.searchFilters.title = '';
    this.searchFilters.location = '';
    this.searchFilters.salaryMin = '';
    this.searchFilters.salaryMax = '';
    this.appliedFilters.set({
      title: '',
      location: '',
      salaryMin: null,
      salaryMax: null,
    });
    this.searchError.set('');
  }

  protected openAccount(): void {
    this.authError.set('');
    this.authNotice.set('');

    if (this.auth.user()) {
      this.profileName.set(this.auth.user()?.displayName ?? '');
      this.profileDialogOpen.set(true);
      return;
    }

    this.authMode.set('login');
    this.authDialogOpen.set(true);
  }

  protected closeAccountDialogs(): void {
    this.authDialogOpen.set(false);
    this.profileDialogOpen.set(false);
    this.editingProfile.set(false);
    this.authForm.password = '';
    this.authError.set('');
    this.authNotice.set('');
  }

  protected switchAuthMode(mode: 'login' | 'register'): void {
    this.authMode.set(mode);
    this.authError.set('');
    this.authNotice.set('');
  }

  protected async submitAuth(): Promise<void> {
    this.authBusy.set(true);
    this.authError.set('');
    this.authNotice.set('');

    try {
      const email = this.authForm.email.trim();
      if (this.authMode() === 'register') {
        await this.auth.register(email, this.authForm.password, this.authForm.name.trim());
        this.authNotice.set('Účet je vytvorený. Poslali sme ti overovací e-mail.');
      } else {
        await this.auth.login(email, this.authForm.password);
      }

      this.profileName.set(this.auth.user()?.displayName ?? this.authForm.name.trim());
      this.authForm.password = '';
      this.authDialogOpen.set(false);
      this.profileDialogOpen.set(true);
    } catch (error) {
      this.authError.set(this.auth.errorMessage(error));
      if (this.auth.user()) {
        this.profileName.set(this.auth.user()?.displayName ?? this.authForm.name.trim());
        this.authForm.password = '';
        this.authDialogOpen.set(false);
        this.profileDialogOpen.set(true);
      }
    } finally {
      this.authBusy.set(false);
    }
  }

  protected async saveProfile(): Promise<void> {
    const name = this.profileName().trim();
    if (!name) {
      this.authError.set('Meno nemôže byť prázdne.');
      return;
    }

    this.authBusy.set(true);
    this.authError.set('');
    this.authNotice.set('');

    try {
      await this.auth.updateDisplayName(name);
      this.editingProfile.set(false);
      this.authNotice.set('Meno profilu bolo aktualizované.');
    } catch (error) {
      this.authError.set(this.auth.errorMessage(error));
    } finally {
      this.authBusy.set(false);
    }
  }

  protected async logout(): Promise<void> {
    this.authBusy.set(true);
    this.authError.set('');

    try {
      await this.auth.logout();
      this.closeAccountDialogs();
      this.authForm.name = '';
      this.authForm.email = '';
    } catch (error) {
      this.authError.set(this.auth.errorMessage(error));
    } finally {
      this.authBusy.set(false);
    }
  }

  protected userInitials(): string {
    const user = this.auth.user();
    const value = user?.displayName?.trim() || user?.email?.split('@')[0] || '?';
    return value
      .split(/[\s._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');
  }
}
