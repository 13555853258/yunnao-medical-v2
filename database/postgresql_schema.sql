-- PostgreSQL 16 schema shared by brain-main-svc and brain-ai-svc.
-- Apply once to an empty database before either backend is started.
BEGIN;

CREATE TABLE public.ai_chat_record (
    id bigint NOT NULL,
    answer text,
    category character varying(20),
    create_time timestamp(6) without time zone,
    feedback character varying(20),
    question text NOT NULL,
    raw_response text,
    session_id character varying(100),
    source character varying(20),
    user_id bigint,
    user_type character varying(20)
);

CREATE SEQUENCE public.ai_chat_record_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.ai_chat_record_id_seq OWNED BY public.ai_chat_record.id;

CREATE TABLE public.ai_knowledge_base (
    id bigint NOT NULL,
    answer text,
    category character varying(50),
    create_time timestamp(6) without time zone,
    keywords character varying(500),
    question character varying(500),
    sort integer,
    status integer,
    update_time timestamp(6) without time zone
);

CREATE SEQUENCE public.ai_knowledge_base_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.ai_knowledge_base_id_seq OWNED BY public.ai_knowledge_base.id;

CREATE TABLE public.critical_value_warning (
    id bigint NOT NULL,
    create_time timestamp(6) without time zone,
    critical_items text,
    doctor_confirm_time timestamp(6) without time zone,
    doctor_id bigint,
    doctor_name character varying(50),
    doctor_remark character varying(500),
    examination_id bigint NOT NULL,
    lab_remark character varying(500),
    patient_id bigint,
    patient_name character varying(50),
    patient_phone character varying(11),
    sms_sent integer,
    status character varying(20),
    warning_level character varying(20),
    alert_level character varying(255),
    confirm_time timestamp(6) without time zone,
    detected_time timestamp(6) without time zone,
    item_name character varying(255),
    item_value character varying(255),
    note character varying(255),
    process_time timestamp(6) without time zone,
    reference_range character varying(255)
);

CREATE SEQUENCE public.critical_value_warning_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.critical_value_warning_id_seq OWNED BY public.critical_value_warning.id;

CREATE TABLE public.department (
    id bigint NOT NULL,
    create_time timestamp(6) without time zone,
    description character varying(255),
    name character varying(50) NOT NULL,
    sort integer,
    update_time timestamp(6) without time zone
);

CREATE SEQUENCE public.department_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.department_id_seq OWNED BY public.department.id;

CREATE TABLE public.doctor (
    id bigint NOT NULL,
    avatar character varying(255),
    create_time timestamp(6) without time zone,
    department_id bigint,
    department_name character varying(255),
    introduction character varying(1000),
    name character varying(50) NOT NULL,
    password character varying(255) NOT NULL,
    phone character varying(255),
    specialty character varying(255),
    title character varying(255),
    update_time timestamp(6) without time zone,
    username character varying(20) NOT NULL
);

CREATE SEQUENCE public.doctor_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.doctor_id_seq OWNED BY public.doctor.id;

CREATE TABLE public.examination (
    id bigint NOT NULL,
    complete_time timestamp(6) without time zone,
    create_time timestamp(6) without time zone,
    department_id bigint,
    doctor_id bigint,
    doctor_name character varying(255),
    item_id bigint,
    item_name character varying(255),
    patient_id bigint,
    patient_name character varying(255),
    registration_id bigint,
    result text,
    result_images text,
    status character varying(255),
    type character varying(255)
);

CREATE TABLE public.examination_ai_interpretation (
    id bigint NOT NULL,
    abnormal_items text,
    create_time timestamp(6) without time zone,
    examination_id bigint NOT NULL,
    interpretation_patient text,
    interpretation_pro text,
    patient_id bigint,
    raw_response text,
    review_reminder character varying(500),
    suggestions text,
    interpretation character varying(255),
    key_findings character varying(255)
);

CREATE SEQUENCE public.examination_ai_interpretation_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.examination_ai_interpretation_id_seq OWNED BY public.examination_ai_interpretation.id;

CREATE TABLE public.examination_ai_review (
    id bigint NOT NULL,
    abnormal_items text,
    examination_id bigint NOT NULL,
    history_compare text,
    lab_staff_id bigint,
    logic_issues text,
    patient_id bigint,
    raw_response text,
    review_result character varying(20),
    review_score integer,
    review_time timestamp(6) without time zone,
    suggestions text,
    warnings text,
    create_time timestamp(6) without time zone,
    doctor_id bigint,
    status character varying(255)
);

CREATE SEQUENCE public.examination_ai_review_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.examination_ai_review_id_seq OWNED BY public.examination_ai_review.id;

CREATE SEQUENCE public.examination_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.examination_id_seq OWNED BY public.examination.id;

CREATE TABLE public.examination_item (
    id bigint NOT NULL,
    description character varying(500),
    name character varying(255),
    price numeric(38,2),
    type character varying(255)
);

CREATE SEQUENCE public.examination_item_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.examination_item_id_seq OWNED BY public.examination_item.id;

CREATE TABLE public.follow_up_plan (
    id bigint NOT NULL,
    completed_times integer,
    create_time timestamp(6) without time zone,
    disease character varying(200),
    doctor_id bigint,
    patient_id bigint NOT NULL,
    plan_type character varying(50),
    registration_id bigint,
    status character varying(20),
    total_times integer
);

CREATE SEQUENCE public.follow_up_plan_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.follow_up_plan_id_seq OWNED BY public.follow_up_plan.id;

CREATE TABLE public.follow_up_record (
    id bigint NOT NULL,
    abnormal_flag integer,
    ai_analysis text,
    answer_json text,
    create_time timestamp(6) without time zone,
    doctor_remark character varying(500),
    follow_up_time timestamp(6) without time zone,
    patient_id bigint,
    plan_id bigint NOT NULL,
    questionnaire_json text,
    status character varying(20)
);

CREATE SEQUENCE public.follow_up_record_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.follow_up_record_id_seq OWNED BY public.follow_up_record.id;

CREATE TABLE public.medical_record (
    id bigint NOT NULL,
    chief_complaint character varying(500),
    create_time timestamp(6) without time zone,
    department_id bigint,
    diagnosis character varying(500),
    doctor_id bigint,
    doctor_name character varying(255),
    past_history text,
    patient_id bigint,
    patient_name character varying(255),
    physical_examination text,
    present_illness text,
    registration_id bigint,
    treatment text,
    update_time timestamp(6) without time zone
);

CREATE TABLE public.medical_record_ai_generate (
    id bigint NOT NULL,
    doctor_id bigint NOT NULL,
    generate_time timestamp(6) without time zone,
    generated_chief_complaint character varying(500),
    generated_diagnosis character varying(500),
    generated_past_history text,
    generated_physical_examination text,
    generated_present_illness text,
    generated_treatment text,
    input_text text,
    input_type character varying(20),
    medical_record_id bigint,
    patient_id bigint,
    raw_response text
);

CREATE SEQUENCE public.medical_record_ai_generate_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.medical_record_ai_generate_id_seq OWNED BY public.medical_record_ai_generate.id;

CREATE SEQUENCE public.medical_record_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.medical_record_id_seq OWNED BY public.medical_record.id;

CREATE TABLE public.medication_guide (
    id bigint NOT NULL,
    create_time timestamp(6) without time zone,
    drugs_json text,
    guide_content text,
    patient_age integer,
    patient_gender character varying(10),
    patient_id bigint,
    prescription_id bigint NOT NULL,
    print_count integer,
    raw_response text,
    ai_analysis character varying(255),
    general_advice text,
    medications character varying(255)
);

CREATE SEQUENCE public.medication_guide_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.medication_guide_id_seq OWNED BY public.medication_guide.id;

CREATE TABLE public.medicine (
    id bigint NOT NULL,
    category_id bigint,
    category_name character varying(255),
    create_time timestamp(6) without time zone,
    description character varying(500),
    manufacturer character varying(255),
    name character varying(255),
    price numeric(38,2),
    specification character varying(255),
    stock integer,
    unit character varying(255)
);

CREATE TABLE public.medicine_category (
    id bigint NOT NULL,
    name character varying(255),
    sort integer
);

CREATE SEQUENCE public.medicine_category_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.medicine_category_id_seq OWNED BY public.medicine_category.id;

CREATE SEQUENCE public.medicine_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.medicine_id_seq OWNED BY public.medicine.id;

CREATE TABLE public.operation_ai_report (
    id bigint NOT NULL,
    create_time timestamp(6) without time zone,
    end_date date,
    forecasts text,
    key_metrics text,
    raw_response text,
    report_type character varying(50),
    start_date date,
    suggestions text,
    summary text,
    trends_analysis text,
    warnings text
);

CREATE SEQUENCE public.operation_ai_report_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.operation_ai_report_id_seq OWNED BY public.operation_ai_report.id;

CREATE TABLE public.patient (
    id bigint NOT NULL,
    address character varying(255),
    age integer,
    allergy_history character varying(500),
    avatar character varying(255),
    create_time timestamp(6) without time zone,
    gender character varying(255),
    id_card character varying(255),
    login_account character varying(50),
    name character varying(255),
    openid character varying(50),
    password_hash character varying(100),
    phone character varying(11),
    update_time timestamp(6) without time zone
);

CREATE SEQUENCE public.patient_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.patient_id_seq OWNED BY public.patient.id;

CREATE TABLE public.prescription (
    id bigint NOT NULL,
    create_time timestamp(6) without time zone,
    department_id bigint,
    dispense_time timestamp(6) without time zone,
    doctor_id bigint,
    doctor_name character varying(255),
    drugs text,
    patient_id bigint,
    patient_name character varying(255),
    registration_id bigint,
    status character varying(255),
    total_amount numeric(38,2)
);

CREATE TABLE public.prescription_ai_review (
    id bigint NOT NULL,
    allergy_risks text,
    doctor_id bigint,
    dosage_issues text,
    drug_interactions text,
    drugs_json text,
    patient_age integer,
    patient_gender character varying(10),
    patient_id bigint,
    patient_weight numeric(5,2),
    prescription_id bigint,
    raw_response text,
    review_result character varying(20),
    review_score integer,
    review_time timestamp(6) without time zone,
    suggestions text,
    warnings text
);

CREATE SEQUENCE public.prescription_ai_review_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.prescription_ai_review_id_seq OWNED BY public.prescription_ai_review.id;

CREATE SEQUENCE public.prescription_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.prescription_id_seq OWNED BY public.prescription.id;

CREATE TABLE public.quality_check_detail (
    id bigint NOT NULL,
    create_time timestamp(6) without time zone,
    doctor_id bigint,
    doctor_name character varying(50),
    problems text,
    record_id bigint,
    rectify_remark character varying(500),
    score integer,
    status character varying(20),
    suggestions text,
    target_id bigint,
    target_type character varying(20)
);

CREATE SEQUENCE public.quality_check_detail_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.quality_check_detail_id_seq OWNED BY public.quality_check_detail.id;

CREATE TABLE public.quality_check_record (
    id bigint NOT NULL,
    avg_score numeric(38,2),
    check_date timestamp(6) without time zone,
    check_type character varying(20),
    checker_type character varying(20),
    create_time timestamp(6) without time zone,
    improvement_suggestions text,
    pass_count integer,
    problem_summary text,
    total_count integer
);

CREATE SEQUENCE public.quality_check_record_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.quality_check_record_id_seq OWNED BY public.quality_check_record.id;

CREATE TABLE public.registration (
    id bigint NOT NULL,
    create_time timestamp(6) without time zone,
    department_id bigint,
    department_name character varying(255),
    doctor_id bigint,
    doctor_name character varying(255),
    patient_id bigint,
    patient_name character varying(255),
    registration_date date,
    status character varying(255),
    time_slot character varying(255),
    update_time timestamp(6) without time zone
);

CREATE SEQUENCE public.registration_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.registration_id_seq OWNED BY public.registration.id;

CREATE TABLE public.staff_account (
    id bigint NOT NULL,
    create_time timestamp(6) without time zone,
    enabled boolean,
    name character varying(50),
    password character varying(100) NOT NULL,
    phone character varying(20),
    role character varying(20) NOT NULL,
    update_time timestamp(6) without time zone,
    username character varying(50) NOT NULL
);

CREATE SEQUENCE public.staff_account_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.staff_account_id_seq OWNED BY public.staff_account.id;

CREATE TABLE public.stock_forecast (
    id bigint NOT NULL,
    category_id bigint,
    create_time timestamp(6) without time zone,
    factors text,
    forecast_data text,
    forecast_period character varying(50),
    forecast_type character varying(20),
    medicine_id bigint,
    purchase_suggestions text,
    raw_response text,
    total_forecast_amount numeric(38,2),
    total_purchase_amount numeric(38,2)
);

CREATE SEQUENCE public.stock_forecast_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.stock_forecast_id_seq OWNED BY public.stock_forecast.id;

CREATE TABLE public.triage_record (
    id bigint NOT NULL,
    ai_analysis text,
    chief_complaint text NOT NULL,
    confidence integer,
    create_time timestamp(6) without time zone,
    patient_id bigint,
    raw_response text,
    recommend_department character varying(100),
    recommend_department_id bigint,
    recommend_doctor_ids character varying(500),
    status character varying(20)
);

CREATE SEQUENCE public.triage_record_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.triage_record_id_seq OWNED BY public.triage_record.id;

ALTER TABLE ONLY public.ai_chat_record ALTER COLUMN id SET DEFAULT nextval('public.ai_chat_record_id_seq'::regclass);

ALTER TABLE ONLY public.ai_knowledge_base ALTER COLUMN id SET DEFAULT nextval('public.ai_knowledge_base_id_seq'::regclass);

ALTER TABLE ONLY public.critical_value_warning ALTER COLUMN id SET DEFAULT nextval('public.critical_value_warning_id_seq'::regclass);

ALTER TABLE ONLY public.department ALTER COLUMN id SET DEFAULT nextval('public.department_id_seq'::regclass);

ALTER TABLE ONLY public.doctor ALTER COLUMN id SET DEFAULT nextval('public.doctor_id_seq'::regclass);

ALTER TABLE ONLY public.examination ALTER COLUMN id SET DEFAULT nextval('public.examination_id_seq'::regclass);

ALTER TABLE ONLY public.examination_ai_interpretation ALTER COLUMN id SET DEFAULT nextval('public.examination_ai_interpretation_id_seq'::regclass);

ALTER TABLE ONLY public.examination_ai_review ALTER COLUMN id SET DEFAULT nextval('public.examination_ai_review_id_seq'::regclass);

ALTER TABLE ONLY public.examination_item ALTER COLUMN id SET DEFAULT nextval('public.examination_item_id_seq'::regclass);

ALTER TABLE ONLY public.follow_up_plan ALTER COLUMN id SET DEFAULT nextval('public.follow_up_plan_id_seq'::regclass);

ALTER TABLE ONLY public.follow_up_record ALTER COLUMN id SET DEFAULT nextval('public.follow_up_record_id_seq'::regclass);

ALTER TABLE ONLY public.medical_record ALTER COLUMN id SET DEFAULT nextval('public.medical_record_id_seq'::regclass);

ALTER TABLE ONLY public.medical_record_ai_generate ALTER COLUMN id SET DEFAULT nextval('public.medical_record_ai_generate_id_seq'::regclass);

ALTER TABLE ONLY public.medication_guide ALTER COLUMN id SET DEFAULT nextval('public.medication_guide_id_seq'::regclass);

ALTER TABLE ONLY public.medicine ALTER COLUMN id SET DEFAULT nextval('public.medicine_id_seq'::regclass);

ALTER TABLE ONLY public.medicine_category ALTER COLUMN id SET DEFAULT nextval('public.medicine_category_id_seq'::regclass);

ALTER TABLE ONLY public.operation_ai_report ALTER COLUMN id SET DEFAULT nextval('public.operation_ai_report_id_seq'::regclass);

ALTER TABLE ONLY public.patient ALTER COLUMN id SET DEFAULT nextval('public.patient_id_seq'::regclass);

ALTER TABLE ONLY public.prescription ALTER COLUMN id SET DEFAULT nextval('public.prescription_id_seq'::regclass);

ALTER TABLE ONLY public.prescription_ai_review ALTER COLUMN id SET DEFAULT nextval('public.prescription_ai_review_id_seq'::regclass);

ALTER TABLE ONLY public.quality_check_detail ALTER COLUMN id SET DEFAULT nextval('public.quality_check_detail_id_seq'::regclass);

ALTER TABLE ONLY public.quality_check_record ALTER COLUMN id SET DEFAULT nextval('public.quality_check_record_id_seq'::regclass);

ALTER TABLE ONLY public.registration ALTER COLUMN id SET DEFAULT nextval('public.registration_id_seq'::regclass);

ALTER TABLE ONLY public.staff_account ALTER COLUMN id SET DEFAULT nextval('public.staff_account_id_seq'::regclass);

ALTER TABLE ONLY public.stock_forecast ALTER COLUMN id SET DEFAULT nextval('public.stock_forecast_id_seq'::regclass);

ALTER TABLE ONLY public.triage_record ALTER COLUMN id SET DEFAULT nextval('public.triage_record_id_seq'::regclass);

ALTER TABLE ONLY public.ai_chat_record
    ADD CONSTRAINT ai_chat_record_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ai_knowledge_base
    ADD CONSTRAINT ai_knowledge_base_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.critical_value_warning
    ADD CONSTRAINT critical_value_warning_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.department
    ADD CONSTRAINT department_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.doctor
    ADD CONSTRAINT doctor_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.examination_ai_interpretation
    ADD CONSTRAINT examination_ai_interpretation_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.examination_ai_review
    ADD CONSTRAINT examination_ai_review_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.examination_item
    ADD CONSTRAINT examination_item_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.examination
    ADD CONSTRAINT examination_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.follow_up_plan
    ADD CONSTRAINT follow_up_plan_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.follow_up_record
    ADD CONSTRAINT follow_up_record_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.medical_record_ai_generate
    ADD CONSTRAINT medical_record_ai_generate_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.medical_record
    ADD CONSTRAINT medical_record_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.medication_guide
    ADD CONSTRAINT medication_guide_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.medicine_category
    ADD CONSTRAINT medicine_category_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.medicine
    ADD CONSTRAINT medicine_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.operation_ai_report
    ADD CONSTRAINT operation_ai_report_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.patient
    ADD CONSTRAINT patient_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.prescription_ai_review
    ADD CONSTRAINT prescription_ai_review_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.prescription
    ADD CONSTRAINT prescription_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.quality_check_detail
    ADD CONSTRAINT quality_check_detail_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.quality_check_record
    ADD CONSTRAINT quality_check_record_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.registration
    ADD CONSTRAINT registration_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.staff_account
    ADD CONSTRAINT staff_account_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.stock_forecast
    ADD CONSTRAINT stock_forecast_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.triage_record
    ADD CONSTRAINT triage_record_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.department
    ADD CONSTRAINT uk_1t68827l97cwyxo9r1u6t4p7d UNIQUE (name);

ALTER TABLE ONLY public.staff_account
    ADD CONSTRAINT uk_78utkofcmp3jsi7dmuvh3jvsg UNIQUE (username);

ALTER TABLE ONLY public.patient
    ADD CONSTRAINT uk_91awipe9r3hg4y60m38qb06ql UNIQUE (openid);

ALTER TABLE ONLY public.patient
    ADD CONSTRAINT uk_9gxe97j2ngjjvtkig6b6jvy91 UNIQUE (phone);

ALTER TABLE ONLY public.doctor
    ADD CONSTRAINT uk_ctspax8ladjoxfko6qkhxwmpb UNIQUE (username);

ALTER TABLE ONLY public.patient
    ADD CONSTRAINT uk_fdakedf58e2phpmnt5et645yh UNIQUE (login_account);

COMMIT;
