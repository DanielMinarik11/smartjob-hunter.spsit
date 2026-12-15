import os
import uuid
from pathlib import Path
from typing import Any

import firebase_admin
from fastapi import APIRouter, Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth, firestore, storage
from pydantic import BaseModel, ConfigDict, Field, model_validator

MAX_CV_SIZE = 10 * 1024 * 1024
CV_CONTENT_TYPES = {
    ".pdf": "application/pdf",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}

firebase_app = firebase_admin.initialize_app(
    options={
        "projectId": os.getenv("FIREBASE_PROJECT_ID", "smartjob-hunter-spsit"),
    }
)
db = firestore.client(app=firebase_app)

bearer = HTTPBearer()


def check_token(
    credentials: HTTPAuthorizationCredentials = Depends(bearer),
) -> dict[str, Any]:
    token = credentials.credentials
    try:
        return auth.verify_id_token(token, app=firebase_app)
    except (ValueError, auth.InvalidIdTokenError) as error:
        raise HTTPException(
            status_code=401,
            detail="Zly token",
            headers={"WWW-Authenticate": "Bearer"},
        ) from error

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:4200,http://127.0.0.1:4200",
    ).split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

router = APIRouter()


class Item(BaseModel):
    name: str


class Product(BaseModel):
    name: str
    price: float


class JobOfferCreate(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    company: str
    title: str
    location: str
    type: str
    remote: str
    salary_min: float = Field(alias="salaryMin", ge=0)
    salary_max: float = Field(alias="salaryMax", ge=0)

    @model_validator(mode="after")
    def validate_salary_range(self) -> "JobOfferCreate":
        if self.salary_min > self.salary_max:
            raise ValueError("Minimálna mzda nemôže byť vyššia ako maximálna mzda.")
        return self


class JobOfferResponse(JobOfferCreate):
    id: str
    date: str
    owner_uid: str = Field(alias="ownerUid")


class JobApplicationResponse(BaseModel):
    id: str
    jobId: str
    cvFileName: str
    status: str


@router.get("/jobs", response_model=list[JobOfferResponse])
def list_job_offers() -> list[dict[str, Any]]:
    documents = (
        db.collection("jobs")
        .order_by("createdAt", direction=firestore.Query.DESCENDING)
        .stream()
    )
    offers = []
    for document in documents:
        offer = document.to_dict()
        offer["id"] = document.id
        offers.append(offer)
    return offers


@router.post("/jobs", response_model=JobOfferResponse)
def create_job_offer(
    offer: JobOfferCreate,
    user: dict[str, Any] = Depends(check_token),
) -> dict[str, Any]:
    data = offer.model_dump(by_alias=True)
    data["ownerUid"] = user["uid"]
    data["date"] = "Zverejnené dnes"
    document = db.collection("jobs").document()
    document.set({**data, "createdAt": firestore.SERVER_TIMESTAMP})
    data["id"] = document.id
    return data


@router.post(
    "/jobs/{job_id}/applications",
    response_model=JobApplicationResponse,
    status_code=201,
)
def apply_to_job(
    job_id: str,
    cv: UploadFile = File(...),
    user: dict[str, Any] = Depends(check_token),
) -> dict[str, str]:
    filename = cv.filename or ""
    extension = Path(filename).suffix.lower()
    if extension not in CV_CONTENT_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Životopis musí byť vo formáte PDF, DOC alebo DOCX.",
        )
    if cv.size is None or cv.size == 0 or cv.size > MAX_CV_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Životopis musí mať veľkosť od 1 bajtu do 10 MB.",
        )

    job = db.collection("jobs").document(job_id).get()
    if not job.exists:
        raise HTTPException(status_code=404, detail="Pracovná ponuka neexistuje.")

    bucket_name = os.getenv("FIREBASE_STORAGE_BUCKET")
    if not bucket_name:
        raise HTTPException(
            status_code=503,
            detail="Nastav FIREBASE_STORAGE_BUCKET na názov Firebase Storage bucketu.",
        )

    application_id = uuid.uuid4().hex
    storage_path = f"applications/{user['uid']}/{application_id}{extension}"
    blob = storage.bucket(bucket_name, app=firebase_app).blob(storage_path)
    cv.file.seek(0)
    blob.upload_from_file(
        cv.file,
        rewind=True,
        size=cv.size,
        content_type=CV_CONTENT_TYPES[extension],
    )

    application_data = {
        "jobId": job_id,
        "candidateUid": user["uid"],
        "candidateEmail": user.get("email", ""),
        "cvFileName": Path(filename).name,
        "cvStoragePath": storage_path,
        "status": "submitted",
        "createdAt": firestore.SERVER_TIMESTAMP,
    }
    db.collection("applications").document(application_id).set(application_data)
    return {
        "id": application_id,
        "jobId": job_id,
        "cvFileName": application_data["cvFileName"],
        "status": application_data["status"],
    }


@router.delete("/jobs/{job_id}", status_code=204)
def delete_job_offer(
    job_id: str,
    user: dict[str, Any] = Depends(check_token),
) -> None:
    document = db.collection("jobs").document(job_id)
    snapshot = document.get()
    if not snapshot.exists:
        raise HTTPException(status_code=404, detail="Pracovná ponuka neexistuje.")
    if snapshot.get("ownerUid") != user["uid"]:
        raise HTTPException(status_code=403, detail="Túto ponuku nemôžeš vymazať.")
    document.delete()


@router.post("/items", dependencies=[Depends(check_token)])
def create_item(item: Item):
    data = item.model_dump()
    collection = db.collection("items")
    result = collection.add(data)
    document = result[1]
    data["id"] = document.id
    return data


@router.post("/products/{product_id}", dependencies=[Depends(check_token)])
def create_product(product_id: str, product: Product):
    data = product.model_dump()
    document = db.collection("products").document(product_id)
    document.set(data)
    data["id"] = product_id
    return data


app.include_router(router)