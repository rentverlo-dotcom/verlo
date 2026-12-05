-- Private bucket for scanned deeds and income evidence.
UPDATE storage.buckets SET file_size_limit=20971520 WHERE id='private-documents' AND (file_size_limit IS NULL OR file_size_limit < 20971520);
