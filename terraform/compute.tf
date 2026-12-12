# 1. Загружаем ваш публичный SSH-ключ в VK Cloud
resource "vkcs_compute_keypair" "base_lms_key" {
  name       = "base-lms-devops-key"
  public_key = file("~/.ssh/id_ed25519.pub")
}

# 2. Ищем конфигурацию ВМ (2 vCPU / 4 GB RAM)
data "vkcs_compute_flavor" "base_lms_flavor" {
  name = "STD2-2-4"
}

# 3. Ищем образ Ubuntu 24.04
data "vkcs_images_image" "ubuntu" {
  visibility = "public"
  most_recent = true
  properties = {
    mcs_os_distro  = "ubuntu"
    mcs_os_version = "24.04"
  }
}

# 4. Создаем виртуальную машину
resource "vkcs_compute_instance" "base_lms_prod" {
  name                    = "base-lms-prod-01"
  flavor_id               = data.vkcs_compute_flavor.base_lms_flavor.id
  key_pair                = vkcs_compute_keypair.base_lms_key.name
  security_group_ids      = [vkcs_networking_secgroup.base_lms_secgroup.id]
  availability_zone       = "MS1"

  block_device {
    uuid                  = data.vkcs_images_image.ubuntu.id
    source_type           = "image"
    volume_size           = 25
    volume_type           = "ceph-ssd"
    destination_type      = "volume"
    delete_on_termination = true
  }

  network {
    uuid = vkcs_networking_network.base_lms_net.id
  }

  depends_on = [
    vkcs_networking_router_interface.base_lms_router_iface
  ]
}

# 5. Выделяем публичный (белый) IP-адрес и привязываем к ВМ
resource "vkcs_networking_floatingip" "base_lms_fip" {
  pool = data.vkcs_networking_network.extnet.name
}

resource "vkcs_compute_floatingip_associate" "base_lms_fip_assoc" {
  floating_ip = vkcs_networking_floatingip.base_lms_fip.address
  instance_id = vkcs_compute_instance.base_lms_prod.id
}

# Выводим готовый IP-адрес в консоль после создания
output "server_public_ip" {
  value       = vkcs_networking_floatingip.base_lms_fip.address
  description = "Публичный IP-адрес продакшен-сервера base-lms"
}
