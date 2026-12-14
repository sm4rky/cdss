# CDSS training — bước 3A

Chỉ thay đổi NestJS backend và test. Không cần Prisma migration: schema đã có CANCELLED, cancelRequestedAt và unique ModelVersion.trainingRunId.

Tất cả endpoint có prefix `/api/v1`, dùng `Authorization: Bearer <Cognito access token>`, AccessTokenGuard và ClinicianGuard. requestedById lấy từ actorId (UUID user nội bộ), không nhận từ body. Chính sách truy cập chung cho mọi CLINICIAN, giống management API; repo chưa có owner-only training. Chưa login: 401; PUBLIC: 403; UUID không hợp lệ: 400; run không tồn tại: 404.

| Method | Endpoint | Thành công |
| --- | --- | --- |
| POST | /training-runs | 202: id, status QUEUED, datasetFrozenAt |
| GET | /training-runs | 200: items, total, page, pageSize, totalPages |
| GET | /training-runs/:id | 200: run, config, proposedFormula, report, baseModelVersion, resultModel |
| POST | /training-runs/:id/cancel | 200: detail với trạng thái đã lưu |
| POST | /training-runs/:id/accept | 200: model DRAFT theo response model management; gọi lại trả model đã liên kết |

Ví dụ tạo run (thay UUID bằng ID thực):

```json
{
  "calculatorVersionId": "<uuid>",
  "baseModelVersionId": "<uuid>",
  "config": {
    "consensusThreshold": 0.75,
    "seed": 42,
    "splitPercentages": { "TRAIN": 60, "VALIDATION": 20, "TEST": 20 },
    "ordinal": { "businessOrderConfirmed": true, "decisionOptionIds": ["<lower-decision-uuid>", "<higher-decision-uuid>"] }
  }
}
```

Response 202: `{"id":"<run-uuid>","status":"QUEUED","datasetFrozenAt":"2026-12-13T12:00:00.000Z"}`. Dùng lại createRun(), toàn bộ validation và transaction đóng băng dataset của 2A, kick dispatcher sau commit của 2B.

Ví dụ list: `GET /api/v1/training-runs?page=1&pageSize=10&calculatorId=<uuid>&status=SUCCEEDED&from=2026-12-01&to=2026-12-13&sortBy=createdAt&sortOrder=desc`.

Các filter khác: calculatorVersionId, baseModelVersionId. page mặc định 1, pageSize mặc định 10, tối đa 100; sortBy cho phép createdAt, updatedAt, status; sortOrder asc/desc. Luôn thêm id asc. from/to là YYYY-MM-DD theo UTC, bao gồm toàn bộ ngày to, dùng dateRange chung với assessment history. List dùng select summary và transaction RepeatableRead cho count/items; không đọc report, proposedFormula, snapshot hay provenance.

Response list: `{"items":[{"id":"<uuid>","status":"SUCCEEDED","baseModelVersionId":"<uuid>","...":"summary fields"}],"total":1,"page":1,"pageSize":10,"totalPages":1}`.

Detail trả report nguyên bản đã lưu: baseline.TEST và selected.TEST là đánh giá base/candidate trên cùng held-out TEST; sampleCounts, confusionMatrixAxes, ordinalDecisionOptionIds và metrics các split được giữ nguyên. Không tính lại, không đưa snapshot, answers hoặc reviewer provenance ra clinician API. resultModel chứa id/version/status/calculatorVersionId để mở draft qua API model hiện có.

Cancel không có body. QUEUED/RUNNING được đổi nguyên tử thành CANCELLED, ghi cancelRequestedAt/finishedAt và xóa lease. Các cập nhật có điều kiện theo status ngăn claim, lease, callback và recovery ghi đè trạng thái hủy. Message RabbitMQ đã gửi có thể vẫn được giao nhưng claim bị từ chối. RUNNING: chỉ dừng chấp nhận kết quả ở backend; Python có thể tiếp tục tác vụ hiện tại. Callback hợp lệ đến sau trả 409 TRAINING_ATTEMPT_STALE. Cancel lặp lại không đổi timestamp. Nếu callback terminal thắng trước, cancel trả terminal đã lưu và không ghi yêu cầu hủy mới.

Accept không có body. Chỉ SUCCEEDED với formula hợp lệ mới tạo model. Dùng formula validator của callback, validation model management và cùng hàm lưu scoring với endpoint scoring. Transaction Serializable tạo model source TRAINING, parentModelId=baseModelVersionId, trainingRunId, cấp max(version)+1, lưu toàn bộ question/option/decision rules. Unique trainingRunId bảo đảm một model/run; retry có giới hạn cho serialization/version collision giống management hiện tại. Mọi lỗi rules rollback cả model và liên kết. Accept lại trả model hiện tại kể cả clinician đã chỉnh sửa/confirm sau đó; không tự publish. Nếu hết retry trả 409 để client thử lại.

Kiểm tra:

- `npm.cmd run typecheck`, `npm.cmd run build`.
- `npm.cmd test -- --runInBand`: unit suite hiện có.
- `npm.cmd run test:e2e -- --runInBand training-clinician`: HTTP guards thật với Cognito verifier/service/database giả lập; kiểm tra 401/403/CLINICIAN, 202, actorId, DTO/query/path, summary select, filter, sorting và date range.
- `test/training-internal.e2e-spec.ts` được bổ sung kiểm tra DB thật: clinician create/list/detail, cancel tranh chấp claim/result/recovery, callback sau hủy, accept đồng thời và rollback khi lưu decision rules thất bại. Chạy với TRAINING_TEST_DATABASE_URL trỏ DB disposable đã migrate; xem thiết lập Python/RabbitMQ smoke trong file test và tài liệu bước 2B.

Chưa xác minh trên môi trường này: PostgreSQL local không lắng nghe, Docker daemon không chạy, TRAINING_TEST_DATABASE_URL chưa được cấu hình. Vì vậy chưa chạy integration DB, Cognito thật hoặc clinician API → RabbitMQ → Python → detail → accept end-to-end. Các ca tranh chấp/rollback được thêm vào test nhưng chưa chứng minh bằng DB thật trong phiên này.


## Dataset preview

POST /api/v1/training-runs/preview nh?n c?ng CreateTrainingRunDto v? Cognito/CLINICIAN guard nh? create, tr? 200 cho config h?p l? k? c? thi?u d? li?u. Kh?ng t?o run/sample ho?c dispatch. prepareDataset d?ng chung trong transaction RepeatableRead cho preview/create: validation actor/model/config, query, consensus, stored answers, snapshot payload v? split allocation. Create lu?n ??c l?i ngu?n khi ???c g?i.

consideredAssessmentCount l? s? assessments trong calculator version c? ?t nh?t m?t feedback t? CLINICIAN v?i decision thu?c questionnaire. Kh?ng ??m assessment kh?ng feedback h?p l? ho?c thu?c questionnaire kh?c. H?a phi?u c? ?u ti?n ph?n lo?i tr??c d??i ng??ng; m?i assessment b? lo?i thu?c ??ng m?t nh?m. labelCounts theo th? t? decision questionnaire v? gi? decision c? 0 m?u.

planSplits l? n?i duy nh?t t?nh largest-remainder allocation v? th? t? hash theo seed; tr? c? splitCounts/emptySplits. assignSplits gi? contract strict cho caller c?; create d?ng c?ng plan v? t? ch?i split r?ng v?i l?i 400 c?. reasons=[] khi canTrain=true, n?u kh?ng l? [{code:"EMPTY_SPLITS",splits:[...]}]. Config/model/stored answers sai v?n tr? l?i hi?n c?.

V? d? k?t qu? fixture ordinal.json v?i consensusThreshold=.75 v? split 60/20/20, ch?y b?ng service test v?i Prisma gi? l?p:

```json
{
  "consideredAssessmentCount": 18,
  "eligibleSampleCount": 18,
  "excludedCounts": { "tiedVotes": 0, "belowConsensusThreshold": 0 },
  "labelCounts": [
    { "decisionOptionId": "00000000-0000-4000-8000-000000000064", "count": 6 },
    { "decisionOptionId": "00000000-0000-4000-8000-000000000065", "count": 6 },
    { "decisionOptionId": "00000000-0000-4000-8000-000000000066", "count": 6 }
  ],
  "splitCounts": { "TRAIN": 11, "VALIDATION": 4, "TEST": 3 },
  "canTrain": true,
  "reasons": []
}
```

Ki?m tra preview: 39 unit tests v? 19 HTTP/query tests ?? qua, typecheck v? build ?? qua. Test m?i training-preview.spec.ts d?ng c?ng fixture g?i preview/create v? ??i chi?u snapshot, label/split counts, ??i threshold/t? l? split, tie, d? li?u 0/1/2 samples, split r?ng, source thay ??i sau preview, validation v? kh?ng ghi/dispatch. HTTP d?ng guard th?t, verifier gi? l?p. Integration DB th?t ?? th?m ca ??i chi?u snapshot v? count b?n ghi tr??c/sau preview nh?ng ch?a ch?y v? m?i tr??ng PostgreSQL/Docker ch?a kh? d?ng.
