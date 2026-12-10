variable "name" {
  description = "Prefix for resource names."
  type        = string
}

variable "bucket_name" {
  description = "Globally unique name of the private bucket holding the built React app."
  type        = string
}

variable "api_origin_domain" {
  description = "DNS name of the API load balancer."
  type        = string
}

variable "api_path_patterns" {
  description = "Paths CloudFront sends to the API instead of the bucket."
  type        = list(string)
  default     = ["/api/*", "/health", "/docs", "/openapi.json"]
}

variable "origin_verify_header" {
  type    = string
  default = "X-Origin-Verify"
}

variable "origin_verify_value" {
  description = "Secret header value the load balancer requires."
  type        = string
  sensitive   = true
}

variable "basic_auth_credentials" {
  description = "\"username:password\" every viewer must supply. Null disables the check."
  type        = string
  default     = null
  sensitive   = true
}

variable "api_read_timeout" {
  description = "Seconds CloudFront waits for the API (60 is the maximum without a quota increase)."
  type        = number
  default     = 60
}

variable "price_class" {
  description = "PriceClass_200 includes edge locations in India."
  type        = string
  default     = "PriceClass_200"
}
