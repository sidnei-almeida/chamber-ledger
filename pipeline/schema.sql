create table if not exists deputies (
    id          integer primary key,
    registry_id integer,
    name        text not null,
    party       text,
    state       text,
    is_person   boolean not null
);

-- Every month since 2009.
create table if not exists monthly_spending (
    deputy_id integer not null references deputies,
    year      smallint not null,
    month     smallint not null,
    category  text not null,
    amount    numeric(12, 2) not null,
    entries   integer not null,
    primary key (deputy_id, year, month, category)
);

-- Single expenses of the current term.
create table if not exists expenses (
    -- The source has no unique id, so this is a hash of the whole row.
    key           uuid primary key,
    deputy_id     integer not null references deputies,
    year          smallint not null,
    month         smallint not null,
    category      text not null,
    supplier      text,
    supplier_cnpj text,
    issued_on     date,
    amount        numeric(12, 2) not null,
    disallowed    numeric(12, 2) not null,
    document_url  text
);
create index if not exists expenses_deputy on expenses (deputy_id, year, month);

-- What the dashboard shows, one row per file of `pipeline.export`.
create table if not exists site_files (
    path    text primary key,
    content text not null
);

create table if not exists loads (
    id        integer generated always as identity primary key,
    loaded_at timestamptz not null default now(),
    added     integer not null,
    removed   integer not null,
    total     integer not null
);
