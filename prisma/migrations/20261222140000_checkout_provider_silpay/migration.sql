ALTER TABLE "CheckoutPaymentSettings" DROP CONSTRAINT IF EXISTS "CheckoutPaymentSettings_provider";
ALTER TABLE "CheckoutPaymentSettings" ADD CONSTRAINT "CheckoutPaymentSettings_provider" CHECK ("provider" IN ('paystack', 'flutterwave', 'silpay'));
