-- Update the live EGR Cleaning catalog row used for NEW quotations.
-- Historical quote_line_items, bill_line_items, and service_history keep their
-- saved descriptions and unit prices; this migration does not touch those tables.

update public.service_pricing
set
  price = 0,
  note = 'Vehicle-based EGR Cleaning. Resolve the price from brand, model, year, and engine. Unlisted vehicles: Contact us for quotation.'
where name ilike '%EGR%'
  and name ilike '%clean%';

-- Guard against leftover Standard / Medium / Complex catalog tiers, if any exist.
update public.service_pricing
set active = false
where name ilike 'EGR Cleaning (Standard)'
   or name ilike 'EGR Cleaning (Medium)'
   or name ilike 'EGR Cleaning (Complex)';
