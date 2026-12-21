terraform {
  required_providers {
    vkcs = {
      source  = "vk-cs/vkcs"
      version = ">= 0.18.0"
    }
  }
}

provider "vkcs" {}
