terraform {
  required_version = ">= 1.5.0"

  backend "s3" {
    bucket                      = "base-lms-tfstate"
    key                         = "prod/terraform.tfstate"
    region                      = "ru-msk"
    endpoints = {
      s3 = "https://hb.ru-msk.vkcloud-storage.ru"
    }
    skip_region_validation      = true
    skip_credentials_validation = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true
    use_path_style              = true
  }
}
