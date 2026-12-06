ALTER TABLE coborder.records DROP CONSTRAINT records_kind_check;
ALTER TABLE coborder.records ADD CONSTRAINT records_kind_check
  CHECK(kind IN ('event','task','handover','project','team','person','rule','memory','feedback','proposal','draft','audit','notification','negotiation','followup','insight'));
