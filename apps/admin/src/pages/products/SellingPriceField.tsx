import { Col, Form, InputNumber } from "antd";

/** Martly's selling price for a size; stores that follow it get its changes. It can't exceed the MRP. */
export function SellingPriceField({ name }: { name: number }) {
  return (
    <Col xs={12} sm={6}>
      <Form.Item
        label="Selling price"
        name={[name, "sellingPrice"]}
        dependencies={[["variants", name, "mrp"]]}
        rules={[
          ({ getFieldValue }) => ({
            validator: (_, value) => {
              const mrp = getFieldValue(["variants", name, "mrp"]);
              if (value == null || mrp == null || Number(value) <= Number(mrp)) return Promise.resolve();
              return Promise.reject(new Error("Can't be above MRP"));
            },
          }),
        ]}
      >
        <InputNumber min={0} step={0.01} style={{ width: "100%" }} placeholder="Selling price" />
      </Form.Item>
    </Col>
  );
}
