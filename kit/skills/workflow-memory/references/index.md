# Память по риску задачи

| Когда читать | Домен |
| --- | --- |
| Тесты, баг, миграция реализации, приёмка | [verification.md](verification.md) |
| SQL, фикстуры, миграции, HTTP smoke | [data.md](data.md) |
| Несколько агентов, сборки, рабочие деревья | [parallel.md](parallel.md) |
| API, рефакторинг, перенос между сервисами | [contracts.md](contracts.md) |
| Интерфейс, формы, CMS, кеширование страниц | [ui.md](ui.md) |
| Процессы, пути в артефакте, освобождение порта, лимиты среды | [runtime.md](runtime.md) |
| Бриф, ревью читаемости, расширение задачи, удаление | [scope.md](scope.md) |

Для инфраструктурных задач выбирай справочник по проверяемому поведению.

| Когда читать | Домен |
| --- | --- |
| Dockerfile, Compose, тома, готовность и балансировка сервисов | [containers-compose.md](containers-compose.md) |
| etcd, реестр активных узлов, lease, watch и кворум | [distributed-coordination.md](distributed-coordination.md) |
| PostgreSQL, Patroni, маршрутизация чтения и записи, RTO/RPO | [postgres-ha.md](postgres-ha.md) |
| Kafka, смещения, идемпотентность, DLQ и consumer lag | [event-pipelines.md](event-pipelines.md) |

Инфраструктурные справочники добавлены 2026-12-08 по лабораторным 1–4 и 6. Источники и дата пересмотра указаны в каждом файле.

Исходные семь доменов сформированы в октябре 2026 года. Наблюдения взяты из patchbay, vualya-crm, vualya-site, foowe-sandbox и employee-portal. Это условия для проверки, а не утверждение о текущих дефектах этих проектов. Подробное обоснование и происхождение — в `docs/kit-improvement-audit-2026-10-15.md` исходного репозитория кита.
