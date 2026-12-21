# 1. Загружаем ваш публичный SSH-ключ в VK Cloud
resource "vkcs_compute_keypair" "base_lms_key" {
  name       = "base-lms-devops-key"
  public_key = file("~/.ssh/id_ed25519.pub")
}

# 2. Шаблон кластера Kubernetes (версию проверь в актуальном списке VK Cloud)
data "vkcs_kubernetes_clustertemplate" "base_lms_template" {
  version = "1.31"
}

data "vkcs_compute_flavor" "base_lms_node_flavor" {
  name = "STD2-2-4"
}

# 4. Ищем образ Ubuntu 24.04
data "vkcs_images_image" "ubuntu" {
  visibility = "public"
  most_recent = true
  properties = {
    mcs_os_distro  = "ubuntu"
    mcs_os_version = "24.04"
  }
}

# 4. Управляемый кластер Kubernetes в приватной сети
resource "vkcs_kubernetes_cluster" "base_lms_k8s" {
  name                = "base-lms-k8s"
  cluster_template_id = data.vkcs_kubernetes_clustertemplate.base_lms_template.id
  network_id          = vkcs_networking_network.base_lms_net.id
  subnet_id           = vkcs_networking_subnet.base_lms_subnet.id
  availability_zone   = "MS1"
  floating_ip_enabled = true

  depends_on = [
    vkcs_networking_router_interface.base_lms_router_iface
  ]
}

# 5. Группа рабочих узлов (минимум для старта и экономии)
resource "vkcs_kubernetes_node_group" "base_lms_workers" {
  cluster_id          = vkcs_kubernetes_cluster.base_lms_k8s.id
  name                = "base-lms-workers"
  flavor_id           = data.vkcs_compute_flavor.base_lms_node_flavor.id
  node_count          = 1
  min_nodes           = 1
  max_nodes           = 3
  autoscaling_enabled = false
  volume_type         = "ceph-ssd"
  volume_size         = 25
}

output "k8s_cluster_id" {
  value       = vkcs_kubernetes_cluster.base_lms_k8s.id
  description = "ID кластера Kubernetes base-lms"
}

output "k8s_api_address" {
  value       = vkcs_kubernetes_cluster.base_lms_k8s.api_address
  description = "Адрес API кластера"
}
