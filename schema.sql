-- KAYEC schema. Run once in Supabase: SQL Editor > New query > Run.
create table events (id uuid primary key default gen_random_uuid(), title text not null, event_date date not null, category text not null, description text, tag text, created_at timestamptz not null default now());
create table posts (id uuid primary key default gen_random_uuid(), title text not null, category text not null, author text, body text not null, created_at timestamptz not null default now());
create table messages (id uuid primary key default gen_random_uuid(), name text not null, email text not null, message text not null, created_at timestamptz not null default now());
create table pledges (id uuid primary key default gen_random_uuid(), name text not null, email text not null, amount integer not null check (amount > 0), frequency text not null check (frequency in ('One-time','Monthly')), created_at timestamptz not null default now());
create table subscribers (id uuid primary key default gen_random_uuid(), email text not null unique, created_at timestamptz not null default now());
create table admins (user_id uuid primary key references auth.users(id) on delete cascade);

create function is_admin() returns boolean language sql security definer stable set search_path = public as
$$ select exists (select 1 from admins where user_id = auth.uid()) $$;

alter table events enable row level security;
alter table posts enable row level security;
alter table messages enable row level security;
alter table pledges enable row level security;
alter table subscribers enable row level security;
alter table admins enable row level security;

-- Public site content: everyone reads, admins write.
create policy "events read" on events for select to anon, authenticated using (true);
create policy "events admin" on events for all to authenticated using (is_admin()) with check (is_admin());
create policy "posts read" on posts for select to anon, authenticated using (true);
create policy "posts admin" on posts for all to authenticated using (is_admin()) with check (is_admin());

-- Visitor submissions: anyone can send, only admins can read or delete.
create policy "messages send" on messages for insert to anon, authenticated with check (char_length(name) between 1 and 120 and email like '%@%' and char_length(message) between 1 and 2000);
create policy "messages admin read" on messages for select to authenticated using (is_admin());
create policy "messages admin delete" on messages for delete to authenticated using (is_admin());
create policy "pledges send" on pledges for insert to anon, authenticated with check (char_length(name) between 1 and 120 and email like '%@%');
create policy "pledges admin read" on pledges for select to authenticated using (is_admin());
create policy "pledges admin delete" on pledges for delete to authenticated using (is_admin());
create policy "subscribers send" on subscribers for insert to anon, authenticated with check (email like '%@%' and char_length(email) <= 254);
create policy "subscribers admin read" on subscribers for select to authenticated using (is_admin());
create policy "subscribers admin delete" on subscribers for delete to authenticated using (is_admin());

-- A signed-in user can see only their own admin row.
create policy "admins self" on admins for select to authenticated using (user_id = auth.uid());

-- Sample content (edit or delete from the Admin page).
insert into events (title, event_date, category, description, tag) values
('Youth open day','2026-12-05','Community','Meet the team, try the programs and sign up. Nairobi, 10:00 to 16:00.','Free'),
('CV and interview clinic','2026-12-12','Workshop','Build a CV and practice interviews with volunteers from local employers.','Free'),
('End-of-year football and music day','2026-12-19','Sports','Friendly matches, open-mic and food. Bring a friend.','Free'),
('New member welcome','2027-01-16','Meetup','An easy start for new members: meet mentors, pick programs, make friends.','Free'),
('Start-your-business bootcamp','2027-02-06','Workshop','A full-day workshop on turning an idea into a plan.','Limited seats'),
('Neighborhood clean-up and tree planting','2027-02-20','Community','Gloves and refreshments provided. Volunteer hours recorded.','Free'),
('Youth leadership evening','2027-03-13','Meetup','Talks and Q&A with young leaders from the community.','Free');
insert into posts (title, category, author, body, created_at) values
('From first workshop to first job','Stories','A KAYEC member','Add a member’s story here: where they started, what they learned and what they do now.','2026-11-20'),
('Scholarships and internships open this month','Opportunities','KAYEC team','List current scholarships, internships and grants for young people, with deadlines and links to apply.','2026-11-15'),
('How to write a CV with no work experience','Guides','Careers volunteer','Start with what you do have: school projects, volunteering, clubs and skills. Keep the CV to one page.','2026-11-08'),
('Applications open for the next mentorship cohort','News','KAYEC team','Share the dates, who can apply and how to sign up through the contact page.','2026-11-01'),
('What our clean-up day taught us about teamwork','Stories','Community action team','Share how the day went, how many volunteers came and what the neighborhood looks like now.','2026-10-25');
