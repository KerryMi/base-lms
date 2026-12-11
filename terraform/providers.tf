terraform {
  required_providers {
    vkcs = {
      source  = "vk-cs/vkcs"
      version = "~> 0.8.0"
    }
  }
}

provider "vkcs" {
  project_id = "8807e885c5774590ad03679a0e3e24d0"
  region     = "RegionOne"
  auth_url   = "https://msk.cloud.vk.ru/infra/identity/v3/"
}
