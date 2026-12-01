import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL } from '../../../core/config/api.config';
import { FirebaseAuthService } from '../../auth/data-access/firebase-auth.service';
import { JobOffersApiService } from './job-offers-api.service';

describe('JobOffersApiService', () => {
  let httpTesting: HttpTestingController;
  let service: JobOffersApiService;
  const auth = { idToken: vi.fn().mockResolvedValue('firebase-id-token') };

  beforeEach(() => {
    auth.idToken.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FirebaseAuthService, useValue: auth },
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    service = TestBed.inject(JobOffersApiService);
  });

  afterEach(() => httpTesting.verify());

  it('loads public offers from the FastAPI jobs endpoint', async () => {
    const offers = service.getJobOffers();
    const request = httpTesting.expectOne(`${API_BASE_URL}/jobs`);
    expect(request.request.method).toBe('GET');
    request.flush([
      {
        id: 'job-1',
        company: 'Firma',
        title: 'Pozícia',
        location: 'Košice',
        type: 'Plný úväzok',
        remote: 'Hybrid',
        salaryMin: 1000,
        salaryMax: 1500,
        date: 'Zverejnené dnes',
        ownerUid: 'user-1',
      },
    ]);

    await expect(offers).resolves.toMatchObject([
      { id: 'job-1', company: 'Firma', letter: 'F', ownerUid: 'user-1' },
    ]);
  });

  it('sends a new offer with the signed-in Firebase ID token', async () => {
    const payload = {
      company: 'Firma',
      title: 'Pozícia',
      location: 'Košice',
      type: 'Plný úväzok',
      remote: 'Hybrid',
      salaryMin: 1000,
      salaryMax: 1500,
    };
    const offer = service.createJobOffer(payload);
    await Promise.resolve();
    await Promise.resolve();
    const request = httpTesting.expectOne(`${API_BASE_URL}/jobs`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Authorization')).toBe('Bearer firebase-id-token');
    expect(request.request.body).toEqual(payload);
    request.flush({ ...payload, id: 'job-1', date: 'Zverejnené dnes', ownerUid: 'user-1' });

    await expect(offer).resolves.toMatchObject({ id: 'job-1', ownerUid: 'user-1' });
    expect(auth.idToken).toHaveBeenCalledOnce();
  });

  it('uploads the selected CV to the authenticated application endpoint', async () => {
    const cv = new File(['resume contents'], 'resume.pdf', { type: 'application/pdf' });
    const application = service.applyToJob('job-1', cv);
    await Promise.resolve();
    await Promise.resolve();
    const request = httpTesting.expectOne(`${API_BASE_URL}/jobs/job-1/applications`);

    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Authorization')).toBe('Bearer firebase-id-token');
    expect(request.request.body).toBeInstanceOf(FormData);
    expect((request.request.body as FormData).get('cv')).toMatchObject({ name: 'resume.pdf' });
    request.flush(null);

    await expect(application).resolves.toBeUndefined();
  });
});
