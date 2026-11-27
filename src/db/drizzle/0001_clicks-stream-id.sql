ALTER TABLE "clicks" ADD COLUMN "stream_id" text;--> statement-breakpoint
ALTER TABLE "clicks" ADD CONSTRAINT "clicks_stream_id_unique" UNIQUE("stream_id");