# Lucra — Auditoría de Margen Neto Real en AWS

[![Lucra CI](https://github.com/sorejuela/lucra/actions/workflows/ci.yml/badge.svg)](https://github.com/sorejuela/lucra/actions/workflows/ci.yml)

> **Hackathon AWS desde Cero · Reto 2: Inteligencia de Datos**  
> Consola financiera serverless en AWS que unifica 4 fuentes heterogéneas de un e-commerce, aísla anomalías en cuarentena, descubre qué productos estrella destruyen margen neto y simula palancas de recuperación en tiempo real.

![Lucra — Consola de Auditoría de Margen Neto Real](assets/lucra-console.png)

- **Demo en vivo (AWS CloudFront HTTPS):** https://d3d25iyib67js0.cloudfront.net
- **API pública (Amazon API Gateway HTTP v2):** https://vi7r7hme57.execute-api.us-east-1.amazonaws.com

---

## 1. Pregunta de negocio y hallazgo

Las tiendas e-commerce registran ventas, costos, entregas y devoluciones en sistemas separados. En el ERP comercial, un producto estrella puede mostrar **> 40 % de margen bruto aparente**, mientras en realidad **pierde dinero neto** por subsidios de envío gratis, retrasos de una transportadora en regiones específicas y devoluciones.

**Pregunta que resuelve Lucra de principio a fin:**
> *¿Qué productos con alto volumen de ventas están destruyendo margen neto real al cruzar ventas, costos ERP, fletes y devoluciones, cuál es la causa raíz exacta y cuánto dinero recuperamos hoy ajustando transportadora, umbral de envío gratis o empaque?*

### Capacidades principales
1. **Auditoría automática multi-fuente:** ingesta de 4 archivos de formatos distintos (`ventas_ecommerce.csv`, `costos_erp.json`, `envios_logistica.csv`, `devoluciones_soporte.json`) vía URLs prefirmadas en **Amazon S3** o ejecución directa de escenarios de prueba sin PII.
2. **Gobernanza y cuarentena de datos:** detección de duplicados, normalización de regiones y aislamiento automático de registros rotos o huérfanos en `S3 quarantine/`.
3. **Diagnóstico financiero + causa raíz:** gráfica espejada en SVG alrededor del eje `$0` contrastando *Margen aparente* frente a *Margen neto real*, cascada de erosión al centavo y matriz interactiva **Transportadora × Región**.
4. **Simulador de decisión, consulta Bedrock y cifras verificadas:** evaluación instantánea de palancas (reasignación de rutas, umbral mínimo de envío gratis, corrección de empaque/pausa de SKUs), exportación del plan en CSV sincronizado al estado simulado actual, memo y consulta interactiva (`POST /runs/{run_id}/ask`) con **Amazon Bedrock (`us.amazon.nova-lite-v1:0`)** y **verificador determinístico de cifras** contra DynamoDB (`✓ N/N cifras verificadas`).

### Lucra frente a alternativas existentes

| Enfoque | Tiempo de implementación | Costo mensual estimado | IA anclada y verificada | Gobernanza multi-fuente |
| --- | --- | --- | --- | --- |
| **Excel / BI manual** | Horas cada semana | Horas de analista + errores manuales | No | Manual, sin cuarentena |
| **Apps SaaS cerradas (TrueProfit / BeProfit)** | Minutos (solo tiendas estándar) | `~$50–$250 USD/mes` fijo | No o caja negra sin trazabilidad | Limitada a conectores de la app |
| **BI clásico / QuickSight + ETL 24/7** | Semanas de ingeniería | `~$185+ USD/mes` base | Opcional de pago adicional | Alta, con costo fijo encendido |
| **Lucra (Serverless AWS)** | Despliegue en minutos con Terraform | **`~$0.0006 USD / auditoría`** (pay-per-use) | **Sí (`Nova Lite` + sello `N/N` vs. DynamoDB)** | **S3 `quarantine/` + Step Functions** |

---

## 2. Casos de uso y recorrido rápido (60 segundos)

| Perfil | Problema diario | Flujo en Lucra y decisión |
| --- | --- | --- |
| **Dirección de E-commerce** | El reporte comercial muestra ventas récord, pero el flujo de caja mensual cae sin explicación clara por SKU. | En **Resumen**, la guía de despacho y la gráfica espejada señalan en 10 s qué productos estrella destruyen margen neto y cuánto se recupera al mes. |
| **Jefatura de Logística** | No hay visibilidad unificada de qué transportadora genera retrasos ni cómo esos retrasos disparan devoluciones por región. | En **Rutas y productos**, la matriz interactiva **Transportadora × Región** aísla exactamente los pares deficitarios y filtra los SKUs afectados antes de renegociar contratos. |
| **Ingeniería de Datos y FinOps** | Consolidar CSV/JSON sucios manualmente toma horas y mantener servidores BI 24/7 cuesta demasiado para auditorías periódicas. | En **Pipeline AWS**, se inspecciona `S3 quarantine/`, el `Run ID` y `Execution ID` de Step Functions, junto al costo medido en vivo (`~$0.0005 USD` por corrida). |

### Video de presentación
- **Demo en video (≤ 5 min):** *Pendiente de enlace público antes del envío final.*

---

## 3. Arquitectura Serverless en AWS (10 servicios)

Toda la infraestructura está definida como código en [infra/](infra/) con **Terraform** y opera 100 % *pay-per-use* sin servidores encendidos 24/7.

```mermaid
flowchart LR
    User["Usuario / Jurado<br/>(HTTPS)"] --> CF["Amazon CloudFront + OAC<br/>(HSTS + CSP + Headers)"]
    CF --> WebS3["Amazon S3<br/>Frontend React/Vite (AES256)"]

    User -->|API REST, Simulador & /ask| APIGW["Amazon API Gateway<br/>HTTP API v2 (CORS + Throttling)"]
    APIGW --> ApiLambda["AWS Lambda<br/>lucra-api (Python 3.13 arm64)"]
    ApiLambda -->|Consultas en vivo| Bedrock

    User -->|PUT Prefirmado| RawS3["Amazon S3 Data Lake<br/>raw/ (AES256)"]
    ApiLambda -->|Dispara| SFN["AWS Step Functions<br/>lucra-audit-pipeline"]

    subgraph Pipeline["Orquestación Serverless (con AWS X-Ray)"]
        SFN --> L1["Lambda Paso 1<br/>etl-quality"]
        L1 -->|Anomalías| QuarS3["S3 quarantine/"]
        L1 -->|Lote limpio| L2["Lambda Paso 2<br/>analytics-engine"]
        L2 -->|Órdenes unificadas| CurS3["S3 curated/"]
        L2 --> L3["Lambda Paso 3<br/>brief-bedrock + verify"]
        L3 --> Bedrock["Amazon Bedrock<br/>Nova Lite (Converse)"]
        L3 --> Choice{"Choice:<br/>¿Fuga >= $5,000?"}
        Choice -->|Sí| SNS["Amazon SNS<br/>lucra-margin-alerts"]
        Choice -->|No| Done["AuditComplete"]
    end

    L1 --> DDB["Amazon DynamoDB<br/>Single-Table On-Demand"]
    L2 --> DDB
    L3 --> DDB
    ApiLambda <--> DDB
    SFN -.-> CW["Amazon CloudWatch<br/>Logs + Dashboard + 6 Alarmas"]
    Pipeline -.-> CW
    Pipeline -.-> XRay["AWS X-Ray<br/>Trazas distribuidas"]
```

### Aporte de cada servicio AWS y medidas de seguridad

| Servicio AWS | Rol en la arquitectura | Aporte a la rúbrica y seguridad |
| --- | --- | --- |
| **Amazon S3** | Data lake por zonas (`raw/`, `quarantine/`, `curated/`) + bucket privado del frontend. | Cifrado `AES256`, bloqueo de acceso público y CORS restringido al dominio de CloudFront. |
| **AWS Step Functions** | Orquesta 3 Lambdas + nodo `Choice` (`CheckCriticalLeakage`) + publicación condicional en SNS con `Retry` y `Catch`. | Trazabilidad visual, ramificación de negocio y tolerancia a fallos. |
| **AWS Lambda (`python3.13`, `arm64`)** | 4 funciones Graviton sin dependencias externas pesadas (solo stdlib + `boto3`). | Roles IAM de mínimo privilegio, sanitización de ARNs/Account ID y menor costo de cómputo. |
| **Amazon DynamoDB** | Tabla única `PAY_PER_REQUEST` (`PK=RUNS`, `PK=RUN#<id>`, `PK=RATELIMIT#ask`) para corridas, KPIs y contadores atómicos. | Lecturas en milisegundos sin `Scan` y control de abuso en `/ask`. |
| **Amazon Bedrock** | `us.amazon.nova-lite-v1:0` vía `Converse API` para memo ejecutivo y consultas interactivas (`/ask`, con fallback a `nova-micro`). | Respuestas ancladas exclusivamente a cifras verificadas + **sello determinístico `N/N` vs. DynamoDB**. |
| **Amazon SNS** | Tópicos `lucra-margin-alerts` (fuga crítica ≥ `$5,000`) y `lucra-ops-alerts` (alarmas operativas). | Alertamiento desacoplado por correo ante pérdidas de negocio o errores técnicos. |
| **Amazon API Gateway (HTTP v2)** | Enrutamiento HTTPS con CORS restringido, *throttling* (`rate=10`, `burst=20`) y guardia horaria anti-abuso. | Protección de presupuesto y API limpia (HTTP 400/429/500 sin fugas internas). |
| **Amazon CloudFront + OAC** | Entrega HTTPS global de la SPA manteniendo el bucket web 100 % privado. | Política de encabezados de seguridad (`HSTS`, `CSP`, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`). |
| **Amazon CloudWatch** | Retención de logs (7 días), dashboard `lucra-observability` y **6 alarmas operativas** conectadas a SNS. | Observabilidad de producción desde el primer despliegue. |
| **AWS X-Ray** | Trazado distribuido activo (`Active`) en las 4 Lambdas y en Step Functions. | Mapa de servicios y latencia exacta de punta a punta. |

### Alineación con los 6 pilares del AWS Well-Architected Framework

| Pilar | Evidencia implementada en Lucra |
| --- | --- |
| **Excelencia operativa** | 100 % Terraform (`infra/` + lockfile multiplataforma), CI en GitHub Actions (`unittest`, `tsc/vite`, `terraform validate`), dashboard y 6 alarmas en CloudWatch. |
| **Seguridad** | Roles IAM por función con mínimo privilegio, S3 privado con OAC + `AES256`, CSP/HSTS en CloudFront, cero Account IDs/ARNs en API y respuestas 500 sanitizadas. |
| **Confiabilidad** | Reintentos exponenciales (`Retry`) y manejo de fallos (`Catch → MarkFailed`) en Step Functions, cuarentena S3 para datos corruptos y fallback determinístico ante indisponibilidad de Bedrock. |
| **Eficiencia de rendimiento** | Lambdas en arquitectura **AWS Graviton (`arm64`)** sin dependencias pesadas, single-table DynamoDB sin `Scan` y caché inmutable en CloudFront para assets. |
| **Optimización de costos** | 100 % *pay-per-use* (`~$0.0006 USD/corrida`), ciclo de vida S3 a 30 días, logs a 7 días, contadores anti-abuso y presupuesto opcional en AWS Budgets (`$2 USD`). |
| **Sostenibilidad** | Cero servidores ociosos 24/7 y cómputo en procesadores `arm64` de menor consumo energético por ejecución. |

---

## 4. Cálculo financiero determinístico y FinOps

Cada orden válida cruza las 4 fuentes y calcula al centavo con `decimal.Decimal`:

- `Ventas netas = (Cantidad × Precio unitario) − Descuento`
- `Margen bruto aparente = Ventas netas − Costo de producto, empaque y fulfillment`
- `Margen neto real = Margen bruto aparente − Comisión de pasarela − (Costo de transportadora − Flete cobrado) − Costo total de devolución`

### Eficiencia FinOps medida en vivo
El panel de **Pipeline AWS** calcula el costo estimado con tarifas públicas de AWS `us-east-1` a partir de las métricas reales medidas en cada ejecución (`raw_kb`, `curated_kb`, `lambda_ms_total` y `bedrock_input_tokens` / `bedrock_output_tokens`):
- **Costo estimado por auditoría completa (~1,200 órdenes / 4 fuentes):** `~$0.0006 USD` con `Nova Lite` (`~275 KB` entrada, `~1,119 KB` salida, `~8–10 s` extremo a extremo con Bedrock + SNS).
- **Costo por consulta libre en Bedrock (`/ask`):** `~$0.0003 USD` por pregunta, protegido con contador horario atómico en DynamoDB (`60 req/h`).
- **Comparativa:** frente a un servidor BI/ETL encendido 24/7 (`~$185/mes`), el enfoque serverless reduce el costo por ejecución a fracciones de centavo.

### Datos, transparencia y limitaciones
- **Datos sintéticos sin PII:** los dos escenarios incluidos (`mes_actual_fuga` y `mes_optimizado`) se generan de forma determinística con `scripts/generate_datasets.py`, con anomalías reales inyectadas y un hallazgo calibrado (`SKU-101`). El mismo pipeline procesa archivos propios subidos directamente a **Amazon S3** vía URLs prefirmadas (validado en producción).
- **Simulador como techo teórico:** el motor de simulación calcula la recuperación determinísticamente sobre los buckets históricos sin modelar elasticidad de demanda (por ejemplo, posible caída de volumen al subir precios o exigir envío mínimo). Por ello se presenta explícitamente como *techo teórico sin elasticidad*.

### Límites actuales y camino de escala
- **Alcance actual (MVP PyME / auditorías de lote):** hasta `2 MB` por archivo de entrada, procesamiento en memoria en AWS Lambda (`512 MB`) y almacenamiento de agregados por corrida en un ítem de DynamoDB (límite nativo de `400 KB`).
- **Evolución a gran escala (millones de órdenes):** disparar ingesta vía **S3 Event Notifications**, escribir `curated/` en **Apache Parquet** particionado por fecha con **AWS Glue** y consultar históricos multi-mes con **Amazon Athena**, conservando exactamente el mismo contrato de agregados hacia DynamoDB, el Simulador y Amazon Bedrock.

---

## 5. Estructura del repositorio

```text
├── .github/workflows/     # CI en GitHub Actions (tests Python, build Vite y terraform validate)
├── assets/                # Captura verificada del producto
├── backend/
│   ├── handlers/          # 4 Lambdas (etl_quality, analytics_engine, brief_bedrock, api)
│   ├── shared/            # storage (S3/DDB + modo local), quality, analytics, brief, ddb
│   ├── sample_data/       # 2 escenarios sintéticos calibrados sin PII
│   ├── tests/             # Suite unittest (calidad, cascada, simulador, /ask, subida y seguridad)
│   └── local_server.py    # Emulador local de API Gateway + Step Functions
├── frontend/              # React + Vite + TypeScript + Tailwind + SVG a medida
├── infra/                 # Terraform completo (storage, lambdas, stepfunctions, SNS/CloudWatch, CDN)
└── scripts/               # Generador determinístico de datasets y deploy con Cache-Control
```

---

## 6. Cómo ejecutar localmente, probar y desplegar

### Pruebas unitarias y ejecución local
```bash
# 1. Regenerar datasets sintéticos calibrados (sin PII)
python3 scripts/generate_datasets.py

# 2. Correr suite de pruebas del backend
python3 -m unittest discover -s backend/tests -v

# 3. Levantar backend local (puerto 8000) y frontend (puerto 5173)
python3 backend/local_server.py
cd frontend && npm install && npm run dev
```

### Despliegue en AWS (Terraform + CloudFront)
```bash
export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION=us-east-1

cd infra
terraform init
terraform apply -auto-approve

# Compilar frontend con la URL de API Gateway, sincronizar a S3 e invalidar CloudFront
../scripts/deploy_frontend.sh
```

### Limpieza de recursos en AWS
```bash
cd infra && terraform destroy -auto-approve
```
