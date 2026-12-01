import { can } from "@martly/shared/permissions";
import { useState, useEffect } from "react";
import { Create, useForm, useSelect } from "@refinedev/antd";
import { useGetIdentity } from "@refinedev/core";
import { Form, Input, Select, InputNumber, Button, Card, Row, Col, AutoComplete, Cascader, Checkbox, Typography, Tag, Tabs, theme } from "antd";
import {
  MinusCircleOutlined,
  PlusOutlined,
  InfoCircleOutlined,
  PictureOutlined,
  SafetyCertificateOutlined,
  AuditOutlined,
  ExperimentOutlined,
  AppstoreOutlined,
  ShopOutlined,
  TranslationOutlined,
} from "@ant-design/icons";
import { ImageUpload } from "../../components/ImageUpload";
import { MultiImageUpload } from "../../components/MultiImageUpload";
import { sectionTitle } from "../../theme";
import { axiosInstance } from "../../providers/data-provider";
import {
  UNIT_TYPES, STORAGE_TYPES, FOOD_TYPES, GST_OPTIONS, COMMON_ALLERGENS, PRODUCT_TYPES,
  REGULATORY_MARKS, COMMON_CERTIFICATIONS, STORAGE_INSTRUCTIONS, PACK_TYPES,
  buildCascaderOptions,
} from "./product-form-options";
import { SellingPriceField } from "./SellingPriceField";
import type { CascaderOption } from "./product-form-options";
import { ReadableSection } from "../../components/ReadableSection";

const { Text } = Typography;

interface StoreRecord {
  id: string;
  name: string;
  address: string;
  status: string;
}

export const ProductCreate = () => {
  const { token } = theme.useToken();
  // Saved as a draft, then opened so it can be reviewed and launched
  const { formProps, saveButtonProps } = useForm({ resource: "products", redirect: "show" });
  const { data: identity } = useGetIdentity<{ role: string; permissions?: string[] }>();
  const isOrgAdmin = !!identity && identity.role !== "SUPER_ADMIN";

  const [cascaderOptions, setCascaderOptions] = useState<CascaderOption[]>([]);

  useEffect(() => {
    axiosInstance.get("/categories/tree").then((res) => {
      setCascaderOptions(buildCascaderOptions(res.data.data));
    }).catch(() => {});
  }, []);

  // Hundreds of brands: search the API as the user types instead of listing a first page only
  const { selectProps: brandSelectProps } = useSelect({
    resource: "brands",
    optionLabel: "name",
    optionValue: "id",
    pagination: { pageSize: 50 },
    onSearch: (value) => [{ field: "q", operator: "contains", value }],
  });

  // Store selection for ORG_ADMIN
  const [stores, setStores] = useState<StoreRecord[]>([]);
  const [selectedStoreIds, setSelectedStoreIds] = useState<string[]>([]);
  const [storesLoaded, setStoresLoaded] = useState(false);

  useEffect(() => {
    if (!isOrgAdmin) return;
    axiosInstance.get("/stores", { params: { pageSize: 200 } }).then((res) => {
      const active = (res.data.data as StoreRecord[]).filter((s) => s.status === "ACTIVE");
      setStores(active);
      setSelectedStoreIds(active.map((s) => s.id)); // default: all selected
      setStoresLoaded(true);
    }).catch(() => {});
  }, [isOrgAdmin]);

  // Inject storeIds and transform categoryPath → categoryId
  const originalOnFinish = formProps.onFinish;
  const handleFinish = (values: Record<string, unknown>) => {
    if (isOrgAdmin && storesLoaded) {
      values.storeIds = selectedStoreIds;
    }
    const path = values.categoryPath as string[] | undefined;
    values.subcategoryId = path?.length ? path[path.length - 1] : null;
    delete values.categoryPath;
    values.draft = true;
    originalOnFinish?.(values);
  };

  return (
    <Create saveButtonProps={saveButtonProps}>
      <ReadableSection>
        <Form {...formProps} onFinish={handleFinish} layout="vertical" initialValues={{ variants: [{ name: "Default", unitType: "PIECE", unitValue: 1 }] }}>
          <Row gutter={[16, 16]}>
            {/* Basic Information */}
            <Col xs={24} lg={16}>
              <Card title={sectionTitle(<InfoCircleOutlined />, "Basic Information")} size="small" style={{ marginBottom: 16 }}>
                <Row gutter={16}>
                  <Col xs={24} sm={12}>
                    <Form.Item label="Name" name="name" rules={[{ required: true }]}>
                      <Input />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="Brand" name="brandId">
                      <Select {...brandSelectProps} allowClear placeholder="Select brand" />
                    </Form.Item>
                  </Col>
                  <Col xs={24}>
                    <Form.Item label="Description" name="description">
                      <Input.TextArea rows={3} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="Category" name="categoryPath">
                      <Cascader
                        options={cascaderOptions}
                        changeOnSelect
                        allowClear
                        placeholder="Select category"
                        showSearch={{
                          filter: (input, path) =>
                            path.some((opt) => String(opt.label).toLowerCase().includes(input.toLowerCase())),
                        }}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="Product Type" name="productType">
                      <Select options={PRODUCT_TYPES} allowClear placeholder="Select product type" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="Food Type" name="foodType">
                      <Select options={FOOD_TYPES} allowClear placeholder="Veg / Non-Veg / Vegan / Egg" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="HSN Code" name="hsnCode">
                      <Input placeholder="HSN/SAC code for GST" />
                    </Form.Item>
                  </Col>
                  <Col xs={24}>
                    <Form.Item label="Tags" name="tags">
                      <Select mode="tags" placeholder="Add tags (e.g. organic, vegan)" />
                    </Form.Item>
                  </Col>
                </Row>
              </Card>
            </Col>

            {/* Image */}
            <Col xs={24} lg={8}>
              <Card title={sectionTitle(<PictureOutlined />, "Image")} size="small" style={{ marginBottom: 16 }}>
                <Form.Item
                  name="imageUrl"
                  getValueFromEvent={(url: string) => url}
                  style={{ marginBottom: 0 }}
                >
                  <ImageUpload />
                </Form.Item>
              </Card>

              <Card title={sectionTitle(<PictureOutlined />, "Additional Images")} size="small" style={{ marginBottom: 16 }}>
                <Form.Item name="images" style={{ marginBottom: 0 }}>
                  <MultiImageUpload acceptPaste />
                </Form.Item>
              </Card>
            </Col>

            {/* Compliance & Tax */}
            <Col xs={24} lg={12}>
              <Card title={sectionTitle(<SafetyCertificateOutlined />, "Compliance & Tax")} size="small" style={{ marginBottom: 16 }}>
                <Row gutter={16}>
                  <Col xs={24} sm={12}>
                    <Form.Item label="GST %" name="gstPercent">
                      <Select options={GST_OPTIONS} allowClear placeholder="Select GST rate" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="FSSAI License" name="fssaiLicense">
                      <Input placeholder="14-digit FSSAI license number" maxLength={14} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="Mfg License No" name="mfgLicenseNo">
                      <Input placeholder="Manufacturing license number" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="Manufacturer Name" name="manufacturerName">
                      <Input placeholder="Manufacturer / brand owner name" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="Country of Origin" name="countryOfOrigin">
                      <Input placeholder="e.g. India" />
                    </Form.Item>
                  </Col>
                </Row>
              </Card>
            </Col>

            {/* FMCG & Regulatory */}
            <Col xs={24} lg={12}>
              <Card title={sectionTitle(<AuditOutlined />, "FMCG & Regulatory")} size="small" style={{ marginBottom: 16 }}>
                <Form.Item label="Regulatory Marks" name="regulatoryMarks">
                  <Select mode="tags" placeholder="Select or type regulatory marks" options={REGULATORY_MARKS} />
                </Form.Item>
                <Form.Item label="Certifications" name="certifications">
                  <Select mode="tags" placeholder="Select or type certifications" options={COMMON_CERTIFICATIONS} />
                </Form.Item>
                <Form.Item label="Danger Warnings" name="dangerWarnings">
                  <Input.TextArea rows={2} placeholder='e.g. "Keep away from children"' />
                </Form.Item>
                <Form.Item label="Usage Instructions" name="usageInstructions">
                  <Input.TextArea rows={2} placeholder="How to use this product" />
                </Form.Item>
              </Card>
            </Col>

            {/* Product Details */}
            <Col xs={24}>
              <Card title={sectionTitle(<ExperimentOutlined />, "Product Details")} size="small" style={{ marginBottom: 16 }}>
                <Row gutter={16}>
                  <Col xs={24} lg={12}>
                    <Form.Item label="Ingredients" name="ingredients">
                      <Input.TextArea rows={3} placeholder="Ingredient list from pack label" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} lg={12}>
                    <Form.Item label="Nutritional Info (JSON)" name="nutritionalInfo">
                      <Input.TextArea rows={3} placeholder='{"energy":"250kcal","protein":"8g","fat":"12g","carbs":"30g"}' />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={8}>
                    <Form.Item label="Allergens" name="allergens">
                      <Select mode="tags" placeholder="Select or type allergens" options={COMMON_ALLERGENS.map((a) => ({ label: a, value: a }))} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={8}>
                    <Form.Item label="Serving Size" name="servingSize">
                      <Input placeholder='e.g. "30g", "1 cup (250ml)"' />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={8}>
                    <Form.Item label="Shelf Life (days)" name="shelfLifeDays">
                      <InputNumber min={1} style={{ width: "100%" }} placeholder="Shelf life in days" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="Storage Type" name="storageType">
                      <Select options={STORAGE_TYPES} allowClear placeholder="Select storage type" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="Storage Instructions" name="storageInstructions">
                      <AutoComplete
                        allowClear
                        placeholder="Select or type custom instructions"
                        options={STORAGE_INSTRUCTIONS.map((s) => ({ label: s, value: s }))}
                        filterOption={(input, option) =>
                          (option?.label as string)?.toLowerCase().includes(input.toLowerCase())
                        }
                      />
                    </Form.Item>
                  </Col>
                </Row>
              </Card>
            </Col>

            {/* Variants */}
            <Col xs={24}>
              <Card title={sectionTitle(<AppstoreOutlined />, "Variants")} size="small">
                <Form.List name="variants">
                  {(fields, { add, remove }) => (
                    <>
                      {fields.map(({ key, name, ...restField }) => (
                        <Card
                          key={key}
                          size="small"
                          style={{ marginBottom: 12, background: token.colorFillAlter }}
                          extra={fields.length > 1 ? <MinusCircleOutlined onClick={() => remove(name)} style={{ color: "#ff4d4f" }} /> : null}
                        >
                          <Row gutter={16}>
                            <Col xs={24} sm={8}>
                              <Form.Item {...restField} label="Variant Name" name={[name, "name"]} rules={[{ required: true, message: "Variant name required" }]}>
                                <Input placeholder="e.g. 500ml" />
                              </Form.Item>
                            </Col>
                            <Col xs={12} sm={8}>
                              <Form.Item {...restField} label="SKU" name={[name, "sku"]}>
                                <Input placeholder="Optional" />
                              </Form.Item>
                            </Col>
                            <Col xs={12} sm={8}>
                              <Form.Item {...restField} label="Barcode" name={[name, "barcode"]}>
                                <Input placeholder="EAN-13" />
                              </Form.Item>
                            </Col>
                            <Col xs={12} sm={6}>
                              <Form.Item {...restField} label="Unit Type" name={[name, "unitType"]} initialValue="PIECE">
                                <Select options={UNIT_TYPES.map((u) => ({ label: u, value: u }))} />
                              </Form.Item>
                            </Col>
                            <Col xs={12} sm={6}>
                              <Form.Item {...restField} label="Unit Value" name={[name, "unitValue"]} initialValue={1}>
                                <InputNumber min={0.01} step={0.01} style={{ width: "100%" }} />
                              </Form.Item>
                            </Col>
                            <Col xs={12} sm={6}>
                              <Form.Item {...restField} label="MRP" name={[name, "mrp"]}>
                                <InputNumber min={0} step={0.01} style={{ width: "100%" }} placeholder="MRP" />
                              </Form.Item>
                            </Col>
                            <SellingPriceField name={name} />
                            <Col xs={12} sm={6}>
                              <Form.Item {...restField} label="Pack Type" name={[name, "packType"]}>
                                <AutoComplete
                                  placeholder="Select or type"
                                  options={PACK_TYPES.map((p) => ({ label: p, value: p }))}
                                  filterOption={(input, option) =>
                                    (option?.label as string)?.toLowerCase().includes(input.toLowerCase())
                                  }
                                />
                              </Form.Item>
                            </Col>
                          </Row>
                        </Card>
                      ))}
                      <Form.Item>
                        <Button type="dashed" onClick={() => add({ name: "", unitType: "PIECE", unitValue: 1 })} block icon={<PlusOutlined />}>
                          Add Variant
                        </Button>
                      </Form.Item>
                    </>
                  )}
                </Form.List>
              </Card>
            </Col>

            {/* Translations */}
            <Col xs={24}>
              <Card title={sectionTitle(<TranslationOutlined />, "Translations")} size="small">
                <Tabs
                  items={[
                    {
                      key: "ta",
                      label: "Tamil (\u0BA4\u0BAE\u0BBF\u0BB4\u0BCD)",
                      children: (
                        <Row gutter={16}>
                          <Col xs={24} sm={12}>
                            <Form.Item label="Name (Tamil)" name={["translations", "ta", "name"]} extra="Leave blank and Martly will translate it">
                              <Input placeholder="\u0BA4\u0BAE\u0BBF\u0BB4\u0BCD \u0BAA\u0BC6\u0BAF\u0BB0\u0BCD" />
                            </Form.Item>
                          </Col>
                          <Col xs={24} sm={12}>
                            <Form.Item label="Description (Tamil)" name={["translations", "ta", "description"]} extra="Leave blank and Martly will translate it">
                              <Input.TextArea rows={2} placeholder="\u0BA4\u0BAE\u0BBF\u0BB4\u0BCD \u0BB5\u0BBF\u0BB5\u0BB0\u0BAE\u0BCD" />
                            </Form.Item>
                          </Col>
                        </Row>
                      ),
                    },
                  ]}
                />
              </Card>
            </Col>

            {/* Store Assignment (ORG_ADMIN only) */}
            {isOrgAdmin && stores.length > 0 && (
              <Col xs={24}>
                <Card
                  title={sectionTitle(<ShopOutlined />, "Assign to Stores")}
                  size="small"
                  extra={
                    <Checkbox
                      checked={selectedStoreIds.length === stores.length}
                      indeterminate={selectedStoreIds.length > 0 && selectedStoreIds.length < stores.length}
                      onChange={(e) =>
                        setSelectedStoreIds(e.target.checked ? stores.map((s) => s.id) : [])
                      }
                    >
                      All
                    </Checkbox>
                  }
                >
                  <Text type="secondary" style={{ display: "block", marginBottom: 12 }}>
                    Product will be assigned to the selected stores with MRP as the default price and stock set to 0.
                  </Text>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {stores.map((store) => (
                      <Checkbox
                        key={store.id}
                        checked={selectedStoreIds.includes(store.id)}
                        onChange={(e) => {
                          setSelectedStoreIds((prev) =>
                            e.target.checked ? [...prev, store.id] : prev.filter((id) => id !== store.id),
                          );
                        }}
                      >
                        <Text strong>{store.name}</Text>
                        <br />
                        <Text type="secondary" style={{ fontSize: 12 }}>{store.address}</Text>
                      </Checkbox>
                    ))}
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <Tag color="blue">{selectedStoreIds.length} of {stores.length} stores selected</Tag>
                  </div>
                </Card>
              </Col>
            )}
          </Row>
        </Form>
      </ReadableSection>
    </Create>
  );
};
