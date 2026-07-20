CREATE TABLE `budgets` (
	`id` text PRIMARY KEY NOT NULL,
	`client_id` text NOT NULL,
	`device_id` text,
	`project_id` text,
	`date` text NOT NULL,
	`items` text,
	`total` real NOT NULL,
	`notes` text,
	`status` text,
	`type` text,
	`title` text,
	`summary` text,
	`scope` text,
	`direct_costs` text,
	`professional_fees` text,
	`timeline` text,
	`payment_terms` text,
	`validity_days` integer,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `clients` (
	`id` text PRIMARY KEY NOT NULL,
	`first_name` text NOT NULL,
	`last_name` text NOT NULL,
	`whatsapp` text NOT NULL,
	`email` text NOT NULL,
	`address` text,
	`photo_url` text,
	`urls` text,
	`custom_fields` text,
	`services` text DEFAULT '{"workshop":true,"projects":false}' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `devices` (
	`id` text PRIMARY KEY NOT NULL,
	`client_id` text NOT NULL,
	`entry_date` text NOT NULL,
	`brand` text NOT NULL,
	`model` text NOT NULL,
	`device_type` text NOT NULL,
	`device_type_other` text,
	`hardware` text NOT NULL,
	`hardware_details` text,
	`problem` text NOT NULL,
	`photos` text,
	`msinfo` text,
	`dxdiag` text,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `hidden_transactions` (
	`id` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE `installments` (
	`id` text PRIMARY KEY NOT NULL,
	`receivable_id` text NOT NULL,
	`number` integer NOT NULL,
	`amount` real NOT NULL,
	`due_date` text NOT NULL,
	`is_paid` integer DEFAULT false NOT NULL,
	`status` text,
	`paid_date` text,
	`transaction_id` text,
	FOREIGN KEY (`receivable_id`) REFERENCES `receivables`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `passkeys` (
	`id` text PRIMARY KEY NOT NULL,
	`public_key` text NOT NULL,
	`counter` integer NOT NULL,
	`transports` text
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`client_id` text NOT NULL,
	`name` text NOT NULL,
	`start_date` text NOT NULL,
	`description` text NOT NULL,
	`status` text NOT NULL,
	`documents` text,
	`notes` text,
	`note_history` text,
	`custom_fields` text,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `receivables` (
	`id` text PRIMARY KEY NOT NULL,
	`client_id` text,
	`title` text NOT NULL,
	`description` text,
	`type` text NOT NULL,
	`total_amount` real NOT NULL,
	`paid_amount` real NOT NULL,
	`start_date` text NOT NULL,
	`due_date` text,
	`period` text,
	`status` text NOT NULL,
	`reference_type` text,
	`reference_id` text,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `service_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`client_id` text NOT NULL,
	`project_id` text,
	`budget_id` text,
	`date` text NOT NULL,
	`description` text NOT NULL,
	`duration` text NOT NULL,
	`amount` real NOT NULL,
	`is_completed` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`budget_id`) REFERENCES `budgets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `service_types` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`default_price` real NOT NULL,
	`category` text
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`password` text,
	`gemini_api_key` text,
	`data` text
);
--> statement-breakpoint
CREATE TABLE `tickets` (
	`id` text PRIMARY KEY NOT NULL,
	`device_id` text NOT NULL,
	`date` text NOT NULL,
	`description` text NOT NULL,
	`resolution` text,
	`resolution_items` text,
	`is_completed` integer DEFAULT false NOT NULL,
	`photos` text,
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `tools` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`url` text NOT NULL,
	`description` text,
	`type` text NOT NULL,
	`file_name` text
);
--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`amount` real NOT NULL,
	`date` text NOT NULL,
	`description` text NOT NULL,
	`category` text NOT NULL,
	`reference_id` text,
	`created_at` text,
	`is_auto` integer,
	`receivable_id` text,
	`installment_id` text,
	FOREIGN KEY (`receivable_id`) REFERENCES `receivables`(`id`) ON UPDATE no action ON DELETE no action
);
