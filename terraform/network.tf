# Получаем данные о внешней сети VK Cloud (для выхода в интернет и белого IP)
data "vkcs_networking_network" "extnet" {
  external = true
}

# Создаем приватную сеть для нашего проекта
resource "vkcs_networking_network" "base_lms_net" {
  name           = "base-lms-network"
  admin_state_up = true
}

# Создаем подсеть
resource "vkcs_networking_subnet" "base_lms_subnet" {
  name            = "base-lms-subnet"
  network_id      = vkcs_networking_network.base_lms_net.id
  cidr            = "10.10.1.0/24"
  dns_nameservers = ["8.8.8.8", "77.88.8.8"]
}

# Создаем роутер и связываем его с внешней сетью
resource "vkcs_networking_router" "base_lms_router" {
  name                = "base-lms-router"
  admin_state_up      = true
  external_network_id = data.vkcs_networking_network.extnet.id
}

# Подключаем нашу приватную подсеть к роутеру
resource "vkcs_networking_router_interface" "base_lms_router_iface" {
  router_id = vkcs_networking_router.base_lms_router.id
  subnet_id = vkcs_networking_subnet.base_lms_subnet.id
}

# Группа безопасности (Firewall): открываем только SSH (22), HTTP (80) и HTTPS (443)
resource "vkcs_networking_secgroup" "base_lms_secgroup" {
  name        = "base-lms-web-sg"
  description = "Security group for base-lms production server"
}

resource "vkcs_networking_secgroup_rule" "ssh" {
  direction         = "ingress"
  port_range_min    = 22
  port_range_max    = 22
  protocol          = "tcp"
  remote_ip_prefix  = "0.0.0.0/0"
  security_group_id = vkcs_networking_secgroup.base_lms_secgroup.id
}

resource "vkcs_networking_secgroup_rule" "http" {
  direction         = "ingress"
  port_range_min    = 80
  port_range_max    = 80
  protocol          = "tcp"
  remote_ip_prefix  = "0.0.0.0/0"
  security_group_id = vkcs_networking_secgroup.base_lms_secgroup.id
}

resource "vkcs_networking_secgroup_rule" "kong_api" {
  direction         = "ingress"
  port_range_min    = 8000
  port_range_max    = 8000
  protocol          = "tcp"
  remote_ip_prefix  = "0.0.0.0/0"
  security_group_id = vkcs_networking_secgroup.base_lms_secgroup.id
}

resource "vkcs_networking_secgroup_rule" "web_ui" {
  direction         = "ingress"
  port_range_min    = 8080
  port_range_max    = 8080
  protocol          = "tcp"
  remote_ip_prefix  = "0.0.0.0/0"
  security_group_id = vkcs_networking_secgroup.base_lms_secgroup.id
}

resource "vkcs_networking_secgroup_rule" "https" {
  direction         = "ingress"
  port_range_min    = 443
  port_range_max    = 443
  protocol          = "tcp"
  remote_ip_prefix  = "0.0.0.0/0"
  security_group_id = vkcs_networking_secgroup.base_lms_secgroup.id
}
