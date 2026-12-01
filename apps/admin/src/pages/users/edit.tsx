import { Edit, useForm } from "@refinedev/antd";
import { useGetIdentity } from "@refinedev/core";
import { Form, Input, Select, Card, Row, Col, message } from "antd";
import { UserOutlined, LockOutlined } from "@ant-design/icons";

import { sectionTitle } from "../../theme";
import { ResponsibilitiesCard, useMemberAddOns } from "./responsibilities";
import { ReadableSection } from "../../components/ReadableSection";

interface Identity {
  role: string;
}

const ALL_ROLES = [
  { label: "Super Admin", value: "SUPER_ADMIN" },
  { label: "Owner", value: "ORG_ADMIN" },
  { label: "Store Manager", value: "STORE_MANAGER" },
  { label: "Staff", value: "STAFF" },
  { label: "Rider", value: "RIDER" },
];

const ORG_ROLES = [
  { label: "Store Manager", value: "STORE_MANAGER" },
  { label: "Staff", value: "STAFF" },
  { label: "Rider", value: "RIDER" },
];

export const UserEdit = () => {
  const { formProps, saveButtonProps, form, id } = useForm({
    resource: "users",
    onMutationSuccess: (res) => {
      member.save(res.data.role).catch((err) => message.error(err?.response?.data?.message ?? "Couldn't save responsibilities"));
    },
  });
  const member = useMemberAddOns(id as string | undefined);
  const role = Form.useWatch("role", form);
  const { data: identity } = useGetIdentity<Identity>();

  const isSuperAdmin = identity?.role === "SUPER_ADMIN";
  const roleOptions = isSuperAdmin ? ALL_ROLES : ORG_ROLES;

  return (
    <Edit saveButtonProps={saveButtonProps}>
      <ReadableSection>
        <Form {...formProps} layout="vertical">
          <Row gutter={[16, 16]}>
            <Col xs={24} lg={12}>
              <Card title={sectionTitle(<UserOutlined />, "User Details")} size="small">
                <Form.Item label="Name" name="name" rules={[{ required: true }]}>
                  <Input />
                </Form.Item>
                <Form.Item
                  label="Email"
                  name="email"
                  rules={[{ required: true, type: "email" }]}
                >
                  <Input disabled={!isSuperAdmin} />
                </Form.Item>
                <Form.Item label="Phone" name="phone" extra="Team members add their own number by OTP in the app">
                  <Input disabled />
                </Form.Item>
                <Form.Item label="Role" name="role" rules={[{ required: true }]}>
                  <Select options={roleOptions} placeholder="Select role" />
                </Form.Item>
              </Card>
            </Col>

            {!isSuperAdmin && (
              <Col xs={24} lg={12}>
                <ResponsibilitiesCard role={role} inOrg={member.inOrg} value={member.addOns} onChange={member.setAddOns} />
              </Col>
            )}

            {isSuperAdmin && (
              <Col xs={24} lg={12}>
                <Card title={sectionTitle(<LockOutlined />, "Change Password")} size="small">
                  <Form.Item
                    label="New Password"
                    name="password"
                    rules={[{ min: 8, message: "Password must be at least 8 characters" }]}
                    extra="Leave blank to keep the current password"
                  >
                    <Input.Password placeholder="Enter new password" />
                  </Form.Item>
                </Card>
              </Col>
            )}
          </Row>
        </Form>
      </ReadableSection>
    </Edit>
  );
};
