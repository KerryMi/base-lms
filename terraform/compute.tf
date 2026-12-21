# 1. Загружаем публичный SSH-ключ в VK Cloud (для аварийного доступа)
resource "vkcs_compute_keypair" "base_lms_key" {
  name       = "base-lms-devops-key"
  public_key = file("~/.ssh/id_ed25519.pub")
}

# 2. Ищем конфигурацию для master и worker-узлов
data "vkcs_compute_flavor" "base_lms_node_flavor" {
  name = "STD2-2-4"
}

# 3. Управляемый кластер Kubernetes v2 в приватной сети
resource "vkcs_kubernetes_cluster_v2" "base_lms_k8s" {
  name                   = "base-lms-k8s"
  description            = "Kubernetes cluster v2 for base-lms"
  version                = "v1.34.2"
  cluster_type           = "standard"
  master_count           = 1
  availability_zones     = ["MS1"]
  master_flavor          = data.vkcs_compute_flavor.base_lms_node_flavor.id
  network_id             = vkcs_networking_network.base_lms_net.id
  subnet_id              = vkcs_networking_subnet.base_lms_subnet.id
  loadbalancer_subnet_id = vkcs_networking_subnet.base_lms_subnet.id
  network_plugin         = "calico"
  pods_ipv4_cidr         = "10.100.0.0/16"

  depends_on = [
    vkcs_networking_router_interface.base_lms_router_iface
  ]
}

# 4. Группа рабочих узлов v2 (минимум для старта и экономии бонусов)
resource "vkcs_kubernetes_node_group_v2" "base_lms_workers" {
  cluster_id             = vkcs_kubernetes_cluster_v2.base_lms_k8s.id
  name                   = "base-lms-workers"
  node_flavor            = data.vkcs_compute_flavor.base_lms_node_flavor.id
  availability_zone      = "MS1"
  scale_type             = "fixed_scale"
  fixed_scale_node_count = 1
  parallel_upgrade_chunk = 40
  disk_type              = "ceph-ssd"
  disk_size              = 25

  depends_on = [
    vkcs_kubernetes_cluster_v2.base_lms_k8s,
  ]
}

output "k8s_cluster_id" {
  value       = vkcs_kubernetes_cluster_v2.base_lms_k8s.id
  description = "ID кластера Kubernetes v2 base-lms"
}