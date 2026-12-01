import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../../../core/config/api.config';
import { FirebaseAuthService } from '../../auth/data-access/firebase-auth.service';

export interface JobOfferInput {
  company: string;
  title: string;
  location: string;
  type: string;
  remote: string;
  salaryMin: number;
  salaryMax: number;
}

export interface JobOffer extends JobOfferInput {
  id: string;
  date: string;
  ownerUid: string;
  letter: string;
  color: string;
  favorite: boolean;
}

interface JobOfferResponse extends JobOfferInput {
  id: string;
  date: string;
  ownerUid: string;
}

const cardColors = [
  'linear-gradient(135deg, #dfe7ff 0%, #c7d1f7 100%)',
  'linear-gradient(135deg, #e5f4ff 0%, #d0e4ff 100%)',
  'linear-gradient(135deg, #dde9ff 0%, #cfe3ff 100%)',
  'linear-gradient(135deg, #e8f7ed 0%, #d4ebdb 100%)',
  'linear-gradient(135deg, #efeaff 0%, #ddd3ff 100%)',
  'linear-gradient(135deg, #e5f7f0 0%, #d0efe3 100%)',
];

@Injectable({ providedIn: 'root' })
export class JobOffersApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(FirebaseAuthService);
  private readonly jobsUrl = `${API_BASE_URL}/jobs`;

  async getJobOffers(): Promise<JobOffer[]> {
    const offers = await firstValueFrom(this.http.get<JobOfferResponse[]>(this.jobsUrl));
    return offers.map((offer) => this.toJobOffer(offer));
  }

  async createJobOffer(offer: JobOfferInput): Promise<JobOffer> {
    const headers = await this.authHeaders();
    const created = await firstValueFrom(
      this.http.post<JobOfferResponse>(this.jobsUrl, offer, { headers }),
    );
    return this.toJobOffer(created);
  }

  async deleteJobOffer(id: string): Promise<void> {
    const headers = await this.authHeaders();
    await firstValueFrom(this.http.delete<void>(`${this.jobsUrl}/${encodeURIComponent(id)}`, { headers }));
  }

  async applyToJob(id: string, cv: File): Promise<void> {
    const headers = await this.authHeaders();
    const formData = new FormData();
    formData.append('cv', cv, cv.name);
    await firstValueFrom(
      this.http.post<void>(
        `${this.jobsUrl}/${encodeURIComponent(id)}/applications`,
        formData,
        { headers },
      ),
    );
  }

  errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const detail =
        typeof error.error === 'object' && error.error !== null
          ? error.error.detail
          : undefined;
      if (typeof detail === 'string') {
        return detail;
      }
      if (error.status === 0) {
        return 'Nepodarilo sa pripojiť k FastAPI. Skontroluj, či server beží.';
      }
      return `Požiadavka zlyhala (HTTP ${error.status}).`;
    }

    return error instanceof Error ? error.message : 'Pri komunikácii s API nastala chyba.';
  }

  private async authHeaders(): Promise<HttpHeaders> {
    return new HttpHeaders({
      Authorization: `Bearer ${await this.auth.idToken()}`,
    });
  }

  private toJobOffer(offer: JobOfferResponse): JobOffer {
    const colorIndex = Array.from(offer.id).reduce(
      (total, character) => total + character.charCodeAt(0),
      0,
    ) % cardColors.length;

    return {
      ...offer,
      letter: offer.company.charAt(0).toUpperCase(),
      color: cardColors[colorIndex],
      favorite: false,
    };
  }
}
